import { NotFound, type PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  buildPublishedWhere,
  getDefaultLocale,
} from '@pravahaone/shared/payload'

import {
  canOverrideCapacityAt,
  canCheckInGuestsAnywhere,
  canCheckInGuestsAt,
} from '../access/predicates'
import type {
  CheckInEvent,
  CheckInRegistration,
  CheckInRow,
} from '../lib/check-in'
import { getEventVenue } from '../lib/get-event-venue'
import { parseTicketCode } from '../lib/ticket'
import { getReservationOptions } from '../options'
import { EVENTS_SLUG, LOCATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { getCheckInWindow } from './check-in'
import {
  buildCheckInRegistration,
  getCheckInRows,
  getStayCheckIn,
  getConfirmingStaff,
} from './get-check-in-answer'
import { getLargestParty } from './party'
import { resolveTicketCode, verifyTicketLinkKey } from './ticket-code'
import { getEventTimezone } from './time-zone'
import { getWaiverFallback, getWaiverText } from './waiver'
import { buildWalletLinks } from './wallet/links'

/**
 * Returns the time a day ago: an event whose last session ended overnight is
 * still on the desk.
 */
const yesterday = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

/**
 * Returns the check-in desk's first page: the current and upcoming events, not
 * cancelled, whose desk the reader works (by the event or its location; whoever
 * manages bookings works every one), each with its registrations counted,
 * earliest first. Anyone else gets `NotFound`.
 */
export const getCheckInEvents = async (
  req: PayloadRequest,
): Promise<CheckInEvent[]> => {
  if (!req.user || !canCheckInGuestsAnywhere(req)) throw new NotFound(req.t)
  const { payload } = req
  const events = await payload.find({
    collection: EVENTS_SLUG,
    depth: 0,
    limit: 0,
    pagination: false,
    locale: req.locale,
    overrideAccess: true,
    where: {
      and: [
        buildPublishedWhere(payload, EVENTS_SLUG, req.locale ?? undefined),
        { cancelled: { not_equals: true } },
        { 'sessions.endTime': { greater_than: yesterday() } },
      ],
    },
  })
  const worked = (
    await Promise.all(
      (events.docs as Event[]).map(async (event) =>
        (await canCheckInGuestsAt(req, event)) ? event : null,
      ),
    )
  ).filter((event) => event !== null)
  const listed = await Promise.all(
    worked.map(async (event): Promise<CheckInEvent> => {
      const starts = (event.sessions ?? []).map((s) => s.startTime).sort()
      const ends = (event.sessions ?? []).map((s) => s.endTime).sort()
      const { totalDocs } = await payload.count({
        collection: REGISTRATIONS_SLUG,
        overrideAccess: true,
        where: {
          and: [
            { event: { equals: event.id } },
            { status: { not_equals: 'cancelled' } },
          ],
        },
      })
      return {
        firstStart: starts[0] ?? null,
        id: String(event.id),
        lastEnd: ends[ends.length - 1] ?? null,
        registrations: totalDocs,
        timezone: await getEventTimezone(payload, event),
        title: event.title,
      }
    }),
  )
  return listed.sort((a, b) =>
    (a.firstStart ?? '').localeCompare(b.firstStart ?? ''),
  )
}

/** What a path segment under the check-in desk opens, for the page to show. */
export type CheckIn =
  | {
      event: CheckInRegistration['event']
      kind: 'event'
      largestParty: null | number
      rows: CheckInRow[]
    }
  | { eventId: string; kind: 'checkIn'; registration: CheckInRegistration }
  | {
      kind: 'ticket'
      location: null | { name: string; timezone?: null | string }
      owner: boolean
      registration: Registration
      waiver: null | {
        acceptedAt?: null | string
        body: unknown
        title: string
      }
      wallet: ReturnType<typeof buildWalletLinks>
    }

/**
 * Returns what the path segment `code` under the check-in desk opens. For a
 * ticket code: the ticket for its owner or for whoever holds its guest's link
 * (`key`), and the desk screen for staff at its event (`view: 'ticket'` shows
 * them the ticket instead). Anything else, for staff, is an event id: that
 * event's check-in list.
 *
 * Whatever the reader may not see throws `NotFound`, which reveals nothing,
 * since a ticket's URL may be in anyone's photos.
 */
export const getCheckIn = async (
  req: PayloadRequest,
  { code, key, view }: { code: string; key?: string; view?: string },
): Promise<CheckIn> => {
  const { payload, user } = req
  const locale = req.locale ?? getDefaultLocale(payload)
  const fallbackLocale = getWaiverFallback(payload, locale)
  const ticket = parseTicketCode(code)
  const linked = Boolean(
    key && ticket && verifyTicketLinkKey(payload, code, key),
  )
  if (!user && !linked) throw new NotFound(req.t)
  const staff = Boolean(user) && canCheckInGuestsAnywhere(req)

  if (!ticket) {
    if (!staff) throw new NotFound(req.t)
    const event = await payload
      .findByID({
        collection: EVENTS_SLUG,
        depth: 0,
        id: code,
        locale: locale as never,
        overrideAccess: true,
      })
      .then((found) => found as Event)
      .catch(() => null)
    if (!event || !(await canCheckInGuestsAt(req, event)))
      throw new NotFound(req.t)
    return {
      event: {
        asksWaiver: Boolean(getId(event.askedWaiver)),
        id: String(event.id),
        sessions: (event.sessions ?? []).map((session) => ({
          endTime: session.endTime,
          firstDay: session.firstDay,
          id: session.id ?? '',
          label: session.label,
          lastDay: session.lastDay,
          startTime: session.startTime,
        })),
        timezone: await getEventTimezone(payload, event),
        title: event.title,
      },
      kind: 'event',
      largestParty: getLargestParty(payload, event),
      rows: await getCheckInRows({ event, payload }),
    }
  }

  const found = await resolveTicketCode(payload, code)
  if (!found) throw new NotFound(req.t)
  const owner =
    Boolean(user) && String(getId(found.customer)) === String(user?.id)
  // The desk screen is for the events whose desk the reader works; other
  // staff see the ticket as its holder would, or nothing.
  const atThisDesk = staff && (await canCheckInGuestsAt(req, found.event))
  if (!owner && !atThisDesk && !linked) throw new NotFound(req.t)

  const registration = (await payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 1,
    id: found.id,
    locale: locale as never,
    overrideAccess: true,
  })) as Registration

  if (atThisDesk && view !== 'ticket') {
    return {
      eventId: String(getId(registration.event)),
      kind: 'checkIn',
      registration: buildCheckInRegistration(registration, {
        checkInWindow: getCheckInWindow(payload, registration.event),
        confirmers: await getConfirmingStaff(req, registration.event),
        currency: getReservationOptions(payload).currency,
        fallbackLocale,
        locale,
        mayOverrideCapacity: await canOverrideCapacityAt(
          req,
          registration.event,
        ),
        secret: payload.secret,
        stay: await getStayCheckIn(payload, registration, { locale }),
        timezone: await getEventTimezone(payload, registration.event),
      }),
    }
  }

  const snapshot =
    typeof registration.waiver?.snapshot === 'object'
      ? registration.waiver.snapshot
      : null
  const wording = getWaiverText(snapshot?.content, locale, fallbackLocale)
  // The location, read with the registration: its name and time zone.
  const locationId =
    typeof registration.event === 'object' && registration.event
      ? getId(registration.event.location)
      : undefined
  const location =
    locationId === undefined
      ? null
      : await payload
          .findByID({
            collection: LOCATIONS_SLUG,
            depth: 0,
            id: locationId,
            locale: locale as never,
            overrideAccess: true,
            select: { name: true, timezone: true },
          })
          .catch(() => null)

  // Named where it is held, the venue before the location, in the
  // location's time zone, else the app's.
  const { heldAt } = getEventVenue({
    location: location as null | { name: string },
    venue:
      typeof registration.event === 'object' ? registration.event?.venue : null,
  })
  return {
    kind: 'ticket',
    location: heldAt
      ? {
          name: heldAt,
          timezone: (location as null | { timezone?: null | string })?.timezone,
        }
      : null,
    owner,
    registration,
    waiver: wording
      ? {
          acceptedAt: registration.waiver?.acceptedAt,
          body: wording.body,
          title: wording.title,
        }
      : null,
    wallet: buildWalletLinks(payload, code),
  }
}
