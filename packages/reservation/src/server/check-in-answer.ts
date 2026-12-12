import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import { idOf } from '@pravahaone/shared'
import {
  refuse,
  defaultLocaleOf,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import {
  locationOfEvent,
  overridesAt,
  checkInGuestsAt,
} from '../access/predicates'
import {
  checkInOpensAt,
  currentSessionOf,
  type CheckInRecord,
  type CheckInContact,
  type CheckInRegistration,
  type CheckInRow,
  type CheckInSession,
  type CheckInStay,
} from '../lib/check-in'
import {
  currencyOf,
  DEFAULT_CHECK_IN_OPENS_MINUTES_BEFORE,
  reservationOptions,
} from '../options'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Reservation, Registration, User } from '../types'
import {
  attendeesOf,
  checkInWindowAt,
  notYourEvent,
  REGISTRANT,
  registrantName,
  requireStaff,
} from './check-in'
import { staffToTell } from './staff-to-tell'
import { computeTicketCode, resolveTicketCode } from './ticket-code'
import { eventTimeZone } from './time-zone'
import { waiverFallbackOf, waiverTextFor } from './waiver'

const userName = (user: unknown): string =>
  typeof user === 'object' && user
    ? (user as User).name || (user as User).email || ''
    : ''

const sessionsOf = (
  sessions: null | Registration['sessions'] | undefined,
  window: number,
): CheckInSession[] =>
  (sessions ?? []).map((session) => ({
    endTime: session.endTime,
    id: session.session,
    label: session.label,
    opensAt: checkInOpensAt(session.startTime, window),
    startTime: session.startTime,
  }))

const checkInsOf = (registration: Registration): CheckInRecord[] =>
  (registration.checkIns ?? []).map((row) => ({
    at: row.at,
    attendee: row.partyMember ?? REGISTRANT,
    by: userName(row.by),
    id: String(row.id),
    session: row.session,
  }))

/**
 * The desk screen's view of one registration, from a read at depth one
 * with access overridden: the people, the rows, the money and the waiver
 * facts, and nothing of the member's document beyond a name and how to
 * reach them.
 */
export const checkInRegistration = (
  registration: Registration,
  {
    currency,
    fallbackLocale,
    locale,
    now = new Date(),
    secret,
    stay = null,
    timeZone,
    checkInWindow = DEFAULT_CHECK_IN_OPENS_MINUTES_BEFORE,
    confirmers = [],
    mayOverrideCapacity = false,
  }: {
    /** How long before a session the desk may check people in, in minutes (`checkInWindowAt`). */
    checkInWindow?: number
    /** The plugin's currency, for a registration whose money names none. */
    currency: string
    /**
     * The language `locale` falls back to (`waiverFallbackOf`), for the
     * waiver's wording.
     */
    fallbackLocale: string
    locale: string
    /** The moment the desk works at, for which session is now. */
    now?: Date
    secret: string
    /** The bed booked with it (`stayCheckInOf`). */
    stay?: CheckInStay
    /** The zone the event's location keeps (`eventTimeZone`), which its times are written in. */
    timeZone: string
    /** Whoever looks after bookings (`whoCanConfirm`), named to the desk. */
    confirmers?: CheckInContact[]
    /** Whether the reader may seat a party over capacity. */
    mayOverrideCapacity?: boolean
  },
): CheckInRegistration => {
  const event =
    typeof registration.event === 'object' ? registration.event : null
  const member =
    typeof registration.customer === 'object' ? registration.customer : null
  const snapshot =
    typeof registration.waiver?.snapshot === 'object'
      ? registration.waiver.snapshot
      : null
  const wording = waiverTextFor(snapshot?.content, locale, fallbackLocale)
  const sessions = sessionsOf(registration.sessions, checkInWindow)
  return {
    asOf: now.toISOString(),
    attendees: attendeesOf(registration),
    checkIns: checkInsOf(registration),
    code: computeTicketCode(secret, registration.id),
    confirmers,
    currentSession: currentSessionOf(sessions, now),
    checkInCode: registration.checkInCode ?? null,
    email: member
      ? (member.email ?? null)
      : (registration.guest?.email ?? null),
    event: {
      asksWaiver: Boolean(idOf(event?.askedWaiver)),
      id: String(idOf(event ?? registration.event)),
      sessions: (event?.sessions ?? []).map((session) => ({
        endTime: session.endTime,
        id: session.id ?? '',
        label: session.label,
        startTime: session.startTime,
      })),
      timeZone,
      title: event?.title ?? '',
    },
    hosted: !registration.customer,
    id: String(registration.id),
    mayOverrideCapacity,
    name: registrantName(registration),
    overrideReason: registration.overrideReason ?? null,
    party: (registration.party ?? []).map((row) => ({
      ageGroup: row.ageGroup,
      gender: row.gender ?? null,
      id: String(row.id),
      name: row.name ?? '',
      needsBed: Boolean(row.needsBed),
    })),
    payment: {
      agreed: registration.payment?.amountAgreed ?? 0,
      currency: registration.payment?.currency ?? currency,
      entries: [...(registration.payment?.entries ?? [])]
        .sort((a, b) => (a.receivedAt ?? '').localeCompare(b.receivedAt ?? ''))
        .map((entry, index) => ({
          amount: entry.amount,
          at: entry.receivedAt ?? '',
          by: userName(entry.enteredBy),
          id: entry.id ?? String(index),
          method: entry.method,
          reference: entry.reference ?? null,
        })),
      paid: registration.payment?.amountPaid ?? 0,
      status: registration.payment?.status ?? 'none',
    },
    phone: member ? null : (registration.guest?.phone ?? null),
    sessions,
    status: registration.status,
    stay,
    waiver: registration.waiver?.accepted
      ? {
          acceptedAt: registration.waiver.acceptedAt ?? null,
          acceptedBy: userName(registration.waiver.acceptedBy) || null,
          locale: registration.waiver.locale ?? null,
          title: wording?.title ?? null,
        }
      : null,
  }
}

/**
 * Returns the bed a registration booked, as the check-in desk shows it: the
 * house, the dates, and the room once the house's coordinator has confirmed the
 * stay. Read with `overrideAccess`, in the request's language.
 */
export const stayCheckInOf = async (
  payload: Payload,
  registration: Pick<Registration, 'lodging' | 'reservation'>,
  { locale, req }: { locale?: string; req?: PayloadRequest } = {},
): Promise<CheckInStay> => {
  const stayId = idOf(registration.reservation)
  if (stayId === undefined) {
    return registration.lodging?.requested
      ? { requested: true, stay: null }
      : null
  }
  const stay = (await payload
    .findByID({
      collection: RESERVATIONS_SLUG,
      depth: 1,
      id: stayId,
      ...(locale ? { locale: locale as TypedLocale } : {}),
      ...(req ? { req } : {}),
      overrideAccess: true,
    })
    .catch(() => null)) as null | Reservation
  if (!stay || stay.status === 'cancelled') {
    return { requested: true, stay: null }
  }
  // A relationship read at depth 1, or its id where it was not.
  const nameOf = (value: unknown): null | string => {
    const name = (value as null | undefined | { name?: unknown })?.name
    return typeof name === 'string' && name ? name : null
  }
  return {
    requested: true,
    stay: {
      arrival: stay.startTime,
      departure: stay.endTime ?? stay.startTime,
      house: nameOf(stay.location) ?? '',
      room: stay.status === 'pending' ? null : nameOf(stay.resource),
      status: stay.status ?? 'pending',
    },
  }
}

/**
 * Whom the desk can ask for what it may not do itself: the event's
 * location's event coordinators and whom the site's `notify.bookings`
 * names (`staffToTell`), by name, email and phone where the address is an
 * account's, the fields a finder is shown of anyone. The desk may not
 * vouch, approve a waitlisted registration or seat a
 * party past capacity, so its screen names who can. Choosing whom to name
 * grants nothing.
 */
export const whoCanConfirm = async (
  req: PayloadRequest,
  event: unknown,
): Promise<CheckInContact[]> => {
  const { payload } = req
  const { slugs } = reservationOptions(payload)
  const addresses = await staffToTell({
    about: 'bookings',
    locationId: await locationOfEvent(req, event),
    req,
  })
  if (addresses.length === 0) return []
  const { docs } = await payload.find({
    collection: slugs.users,
    depth: 0,
    limit: addresses.length,
    overrideAccess: true,
    pagination: false,
    req,
    where: { email: { in: addresses } },
  })
  const accounts = new Map(
    (docs as (User & { phoneNumber?: null | string })[]).map((user) => [
      user.email,
      user,
    ]),
  )
  return addresses
    .map((email) => {
      const user = accounts.get(email)
      return {
        email,
        name: user?.name || null,
        phone: user?.phoneNumber || null,
      }
    })
    .sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email))
}

/**
 * Returns what a check-in desk endpoint answers with: the desk's view of the
 * registration. The desk reads no registration through the collection, and the
 * registration read with `overrideAccess` at depth 1 holds the member's whole
 * account and those of the staff who touched it; the view holds only the
 * guest's name and contact details.
 */
export const checkInAnswer = async (
  req: PayloadRequest,
  id: number | string,
): Promise<CheckInRegistration> => {
  const defaultLocale = defaultLocaleOf(req.payload)
  const locale = isSiteLocale(req.payload, req.locale)
    ? req.locale
    : defaultLocale
  const registration = (await req.payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 1,
    id,
    locale: locale as TypedLocale,
    overrideAccess: true,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as Registration
  return checkInRegistration(registration, {
    currency: reservationOptions(req.payload).currency,
    fallbackLocale: waiverFallbackOf(req.payload, locale),
    locale,
    secret: req.payload.secret,
    stay: await stayCheckInOf(req.payload, registration, { locale, req }),
    timeZone: await eventTimeZone(req.payload, registration.event, req),
    checkInWindow: checkInWindowAt(req.payload, registration.event),
    confirmers: await whoCanConfirm(req, registration.event),
    mayOverrideCapacity: await overridesAt(req, registration.event),
  })
}

/**
 * The desk's view of the registration a ticket code names, for whoever
 * works the desk: what a scan at the desk shows before anyone is ticked.
 * A code this server did not issue is refused, and so is anyone who does
 * not work the desk, whatever the code, and a desk that does not work the
 * ticket's event.
 */
export const checkInAnswerForCode = async (
  req: PayloadRequest,
  code: string,
): Promise<CheckInRegistration> => {
  requireStaff(req)
  const registration = await resolveTicketCode(req.payload, code, req)
  if (!registration) {
    throw refuse(
      404,
      'reservation.refusals.checkIn.notATicket',
      'That code is not a ticket this site issued.',
    )
  }
  if (!(await checkInGuestsAt(req, registration.event))) throw notYourEvent()
  return checkInAnswer(req, registration.id)
}

/** A booking's open report, populated, as a desk row shows it. */
const reportedOf = (report: unknown): CheckInRow['reported'] => {
  if (!report || typeof report !== 'object') return null
  const { createdAt, method, reference } = report as {
    createdAt?: string
    method?: string
    reference?: null | string
  }
  return createdAt && method
    ? { at: createdAt, method, reference: reference ?? null }
    : null
}

/**
 * An event's registrations as the desk list shows them, every status but
 * cancelled, the registrant's name first: what a name search runs over,
 * and what the printable attendance list prints.
 */
export const checkInRows = async ({
  event,
  payload,
  req,
}: {
  event: Pick<Event, 'id'>
  payload: Payload
  req?: PayloadRequest
}): Promise<CheckInRow[]> => {
  const registrations = await payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 1,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { event: { equals: event.id } },
        { status: { not_equals: 'cancelled' } },
      ],
    },
  })
  const rows = (registrations.docs as Registration[]).map(
    (registration): CheckInRow => {
      const member =
        typeof registration.customer === 'object' ? registration.customer : null
      const checkedIn: Record<string, number> = {}
      for (const row of registration.checkIns ?? []) {
        checkedIn[row.session] = (checkedIn[row.session] ?? 0) + 1
      }
      return {
        checkedIn,
        code: computeTicketCode(payload.secret, registration.id),
        currency: currencyOf(registration.payment, payload),
        declaredMethod: registration.payment?.declaredMethod ?? null,
        checkInCode: registration.checkInCode ?? null,
        email: member
          ? (member.email ?? null)
          : (registration.guest?.email ?? null),
        guestCount: registration.guestCount ?? 1,
        id: String(registration.id),
        name: registrantName(registration),
        // A bank debit in progress is not owed: the line shows `processing`,
        // and neither "Owing only" nor its total counts it.
        owing:
          registration.payment?.status === 'processing'
            ? 0
            : Math.max(
                0,
                (registration.payment?.amountAgreed ?? 0) -
                  (registration.payment?.amountPaid ?? 0),
              ),
        party: attendeesOf(registration)
          .filter((attendee) => !attendee.registrant)
          .map(({ accountName, minor, name }) => ({
            accountName,
            minor,
            name,
          })),
        paymentStatus: registration.payment?.status ?? 'none',
        reported: reportedOf(registration.payment?.report),
        sessions: (registration.sessions ?? []).map(
          (session) => session.session,
        ),
        status: registration.status,
      }
    },
  )
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}
