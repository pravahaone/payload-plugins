import { NotFound, type PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'
import { publishedWhere } from '@pravahaone/shared/payload'

import {
  overridesAt,
  checkInGuestsAnywhere,
  checkInGuestsAt,
} from '../access/predicates'
import type {
  CheckInEvent,
  CheckInRegistration,
  CheckInRow,
} from '../lib/check-in'
import { eventPlace } from '../lib/event-place'
import { parseTicketCode } from '../lib/ticket'
import { defaultLocaleOf } from '../locales'
import { reservationOptions } from '../options'
import { EVENTS_SLUG, LOCATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { checkInWindowAt } from './check-in'
import {
  checkInRegistration,
  checkInRows,
  stayCheckInOf,
  whoCanConfirm,
} from './check-in-answer'
import { largestPartyAt } from './party'
import { resolveTicketCode, verifyTicketLinkKey } from './ticket-code'
import { eventTimeZone } from './time-zone'
import { waiverTextFor } from './waiver'
import { walletLinks } from './wallet/links'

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
export const checkInEventsOf = async (
  req: PayloadRequest,
): Promise<CheckInEvent[]> => {
  if (!req.user || !checkInGuestsAnywhere(req)) throw new NotFound(req.t)
  const { payload } = req
  const events = await payload.find({
    collection: EVENTS_SLUG,
    depth: 0,
    limit: 50,
    pagination: false,
    locale: req.locale,
    overrideAccess: true,
    where: {
      and: [
        publishedWhere(payload, EVENTS_SLUG, req.locale ?? undefined),
        { cancelled: { not_equals: true } },
        { 'sessions.endTime': { greater_than: yesterday() } },
      ],
    },
  })
  const worked = (
    await Promise.all(
      (events.docs as Event[]).map(async (event) =>
        (await checkInGuestsAt(req, event)) ? event : null,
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
        timeZone: await eventTimeZone(payload, event),
        title: event.title,
      }
    }),
  )
  return listed.sort((a, b) =>
    (a.firstStart ?? '').localeCompare(b.firstStart ?? ''),
  )
}

/** What a segment under the desk opens, for the page to draw. */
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
      location: null | { name: string; timeZone?: null | string }
      owner: boolean
      registration: Registration
      waiver: null | {
        acceptedAt?: null | string
        body: unknown
        title: string
      }
      wallet: ReturnType<typeof walletLinks>
    }

/**
 * What the segment `code` under the desk opens. A ticket code: the
 * registration's ticket for its owner, or for whoever holds its guest's
 * link (`key`), and the desk screen for staff at its event (`view:
 * 'ticket'` shows them the ticket instead). Anything else, for staff, is
 * an event id: that event's desk list.
 */
export const checkInOf = async (
  req: PayloadRequest,
  { code, key, view }: { code: string; key?: string; view?: string },
): Promise<CheckIn> => {
  const { payload, user } = req
  const locale = req.locale ?? defaultLocaleOf(payload)
  const defaultLocale = defaultLocaleOf(payload)
  const ticket = parseTicketCode(code)
  const linked = Boolean(
    key && ticket && verifyTicketLinkKey(payload.secret, code, key),
  )
  if (!user && !linked) throw new NotFound(req.t)
  const staff = Boolean(user) && checkInGuestsAnywhere(req)

  if (!ticket) {
    if (!staff) throw new NotFound(req.t)
    const event = await payload
      .findByID({
        collection: EVENTS_SLUG,
        depth: 0,
        fallbackLocale: defaultLocale as never,
        id: code,
        locale: locale as never,
        overrideAccess: true,
      })
      .then((found) => found as Event)
      .catch(() => null)
    if (!event || !(await checkInGuestsAt(req, event)))
      throw new NotFound(req.t)
    return {
      event: {
        asksWaiver: Boolean(idOf(event.askedWaiver)),
        id: String(event.id),
        sessions: (event.sessions ?? []).map((session) => ({
          endTime: session.endTime,
          id: session.id ?? '',
          label: session.label,
          startTime: session.startTime,
        })),
        timeZone: await eventTimeZone(payload, event),
        title: event.title,
      },
      kind: 'event',
      largestParty: largestPartyAt(payload, event),
      rows: await checkInRows({ event, payload }),
    }
  }

  const found = await resolveTicketCode(payload, code)
  if (!found) throw new NotFound(req.t)
  const owner =
    Boolean(user) && String(idOf(found.customer)) === String(user?.id)
  // The desk screen is for the events whose desk the reader works; other
  // staff see the ticket as its holder would, or nothing.
  const atThisDesk = staff && (await checkInGuestsAt(req, found.event))
  if (!owner && !atThisDesk && !linked) throw new NotFound(req.t)

  const registration = (await payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 1,
    fallbackLocale: defaultLocale as never,
    id: found.id,
    locale: locale as never,
    overrideAccess: true,
  })) as Registration

  if (atThisDesk && view !== 'ticket') {
    return {
      eventId: String(idOf(registration.event)),
      kind: 'checkIn',
      registration: checkInRegistration(registration, {
        checkInWindow: checkInWindowAt(payload, registration.event),
        confirmers: await whoCanConfirm(req, registration.event),
        currency: reservationOptions(payload).currency,
        defaultLocale,
        locale,
        mayOverrideCapacity: await overridesAt(req, registration.event),
        secret: payload.secret,
        stay: await stayCheckInOf(payload, registration, { locale }),
        timeZone: await eventTimeZone(payload, registration.event),
      }),
    }
  }

  const snapshot =
    typeof registration.waiver?.snapshot === 'object'
      ? registration.waiver.snapshot
      : null
  const wording = waiverTextFor(snapshot?.content, locale, defaultLocale)
  // The venue, read beside the registration: its name and its clock.
  const locationId =
    typeof registration.event === 'object' && registration.event
      ? idOf(registration.event.location)
      : undefined
  const location =
    locationId === undefined
      ? null
      : await payload
          .findByID({
            collection: LOCATIONS_SLUG,
            depth: 0,
            fallbackLocale: defaultLocale as never,
            id: locationId,
            locale: locale as never,
            overrideAccess: true,
            select: { name: true, timeZone: true },
          })
          .catch(() => null)

  // Named where it is held, the venue in words before the location, on the
  // location's clock, else the site's.
  const { heldAt } = eventPlace({
    location: location as null | { name: string },
    venue:
      typeof registration.event === 'object' ? registration.event?.venue : null,
  })
  return {
    kind: 'ticket',
    location: heldAt
      ? {
          name: heldAt,
          timeZone: (location as null | { timeZone?: null | string })?.timeZone,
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
    wallet: walletLinks(payload, code),
  }
}
