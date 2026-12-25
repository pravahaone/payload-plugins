import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import {
  getEventLocation,
  canOverrideCapacityAt,
  canCheckInGuestsAt,
} from '../access/predicates'
import {
  getCheckInOpenTime,
  getCurrentSession,
  type CheckInRecord,
  type CheckInContact,
  type CheckInRegistration,
  type CheckInRow,
  type CheckInSession,
  type CheckInStay,
} from '../lib/check-in'
import {
  getCurrency,
  DEFAULT_CHECK_IN_OPENS_MINUTES_BEFORE,
  getReservationOptions,
} from '../options'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Reservation, Registration, User } from '../types'
import {
  getAttendees,
  getCheckInWindow,
  createNotYourEventError,
  REGISTRANT,
  getRegistrantName,
  requireStaff,
} from './check-in'
import { getStaffRecipients } from './get-staff-recipients'
import { computeTicketCode, resolveTicketCode } from './ticket-code'
import { getEventTimezone } from './time-zone'
import { getWaiverFallback, getWaiverText } from './waiver'

const userName = (user: unknown): string =>
  typeof user === 'object' && user
    ? (user as User).name || (user as User).email || ''
    : ''

const getCheckInSessions = (
  sessions: null | Registration['sessions'] | undefined,
  window: number,
): CheckInSession[] =>
  (sessions ?? []).map((session) => ({
    endTime: session.endTime,
    firstDay: session.firstDay,
    id: session.session,
    label: session.label,
    lastDay: session.lastDay,
    opensAt: getCheckInOpenTime(session.startTime, window),
    startTime: session.startTime,
  }))

const getCheckIns = (registration: Registration): CheckInRecord[] =>
  (registration.checkIns ?? []).map((row) => ({
    at: row.at,
    attendee: row.partyMember ?? REGISTRANT,
    by: userName(row.by),
    id: String(row.id),
    session: row.session,
  }))

/**
 * Builds the check-in desk screen's view of one registration, from a read at
 * depth 1 with `overrideAccess`: the people, the check-ins, the money and the
 * waiver, and nothing of the member's document beyond a name and contact
 * details.
 */
export const buildCheckInRegistration = (
  registration: Registration,
  {
    currency,
    fallbackLocale,
    locale,
    now = new Date(),
    secret,
    stay = null,
    timezone,
    checkInWindow = DEFAULT_CHECK_IN_OPENS_MINUTES_BEFORE,
    confirmers = [],
    mayOverrideCapacity = false,
  }: {
    /**
     * How long before a session the desk may check people in, in minutes
     * (`getCheckInWindow`).
     */
    checkInWindow?: number
    /** The plugin's currency, for a registration whose money names none. */
    currency: string
    /**
     * The language `locale` falls back to (`getWaiverFallback`), for the
     * waiver's wording.
     */
    fallbackLocale: string
    locale: string
    /** The current time at the desk, for which session is now. */
    now?: Date
    secret: string
    /** The bed booked with it (`getStayCheckIn`). */
    stay?: CheckInStay
    /**
     * The time zone of the event's location (`getEventTimezone`), which its
     * times are written in.
     */
    timezone: string
    /** Whoever manages bookings (`getConfirmingStaff`), named to the desk. */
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
  const wording = getWaiverText(snapshot?.content, locale, fallbackLocale)
  const sessions = getCheckInSessions(registration.sessions, checkInWindow)
  return {
    asOf: now.toISOString(),
    attendees: getAttendees(registration),
    checkIns: getCheckIns(registration),
    code: computeTicketCode(secret, registration.id),
    confirmers,
    currentSession: getCurrentSession(sessions, now),
    checkInCode: registration.checkInCode ?? null,
    email: member
      ? (member.email ?? null)
      : (registration.guest?.email ?? null),
    event: {
      asksWaiver: Boolean(getId(event?.askedWaiver)),
      id: String(getId(event ?? registration.event)),
      sessions: (event?.sessions ?? []).map((session) => ({
        endTime: session.endTime,
        firstDay: session.firstDay,
        id: session.id ?? '',
        label: session.label,
        lastDay: session.lastDay,
        startTime: session.startTime,
      })),
      timezone,
      title: event?.title ?? '',
    },
    hosted: !registration.customer,
    id: String(registration.id),
    mayOverrideCapacity,
    name: getRegistrantName(registration),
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
export const getStayCheckIn = async (
  payload: Payload,
  registration: Pick<Registration, 'lodging' | 'reservation'>,
  { locale, req }: { locale?: string; req?: PayloadRequest } = {},
): Promise<CheckInStay> => {
  const stayId = getId(registration.reservation)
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
  const getStoredName = (value: unknown): null | string => {
    const name = (value as null | undefined | { name?: unknown })?.name
    return typeof name === 'string' && name ? name : null
  }
  return {
    requested: true,
    stay: {
      arrival: stay.startTime,
      departure: stay.endTime ?? stay.startTime,
      house: getStoredName(stay.location) ?? '',
      room: stay.status === 'pending' ? null : getStoredName(stay.resource),
      status: stay.status ?? 'pending',
    },
  }
}

/**
 * Returns whom the check-in desk can ask for what it may not do itself (vouch,
 * approve a waitlisted registration or seat a party over capacity): the event
 * coordinators of the event's location and whom the app's `notify.bookings`
 * returns (`getStaffRecipients`), by name, email, and phone where the address
 * is an account's. Being named grants nothing.
 */
export const getConfirmingStaff = async (
  req: PayloadRequest,
  event: unknown,
): Promise<CheckInContact[]> => {
  const { payload } = req
  const { slugMap: slugs } = getReservationOptions(payload)
  const addresses = await getStaffRecipients({
    about: 'bookings',
    locationId: await getEventLocation(req, event),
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
export const getCheckInAnswer = async (
  req: PayloadRequest,
  id: number | string,
): Promise<CheckInRegistration> => {
  const defaultLocale = getDefaultLocale(req.payload)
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
  return buildCheckInRegistration(registration, {
    currency: getReservationOptions(req.payload).currency,
    fallbackLocale: getWaiverFallback(req.payload, locale),
    locale,
    secret: req.payload.secret,
    stay: await getStayCheckIn(req.payload, registration, { locale, req }),
    timezone: await getEventTimezone(req.payload, registration.event, req),
    checkInWindow: getCheckInWindow(req.payload, registration.event),
    confirmers: await getConfirmingStaff(req, registration.event),
    mayOverrideCapacity: await canOverrideCapacityAt(req, registration.event),
  })
}

/**
 * Returns the check-in desk's view of the registration a ticket code names, for
 * whoever works the desk: what a scan shows before anyone is checked in.
 * Refuses a code this server did not issue, anyone who does not work a desk,
 * and staff who do not work the ticket's event.
 */
export const getCheckInAnswerByCode = async (
  req: PayloadRequest,
  code: string,
): Promise<CheckInRegistration> => {
  requireStaff(req)
  const registration = await resolveTicketCode(req.payload, code, req)
  if (!registration) {
    throw createRefusalError(
      404,
      'reservation.refusals.checkIn.notATicket',
      'That code is not a ticket this site issued.',
    )
  }
  if (!(await canCheckInGuestsAt(req, registration.event)))
    throw createNotYourEventError()
  return getCheckInAnswer(req, registration.id)
}

/**
 * Returns a booking's open payment report, populated, as the check-in list
 * shows it.
 */
const parseReported = (report: unknown): CheckInRow['reported'] => {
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
 * Returns an event's registrations as the check-in list shows them, every
 * status but cancelled, the registrant's name first: what a name search runs
 * over, and what the printable attendance list prints.
 */
export const getCheckInRows = async ({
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
        currency: getCurrency(registration.payment, payload),
        declaredMethod: registration.payment?.declaredMethod ?? null,
        checkInCode: registration.checkInCode ?? null,
        email: member
          ? (member.email ?? null)
          : (registration.guest?.email ?? null),
        guestCount: registration.guestCount ?? 1,
        id: String(registration.id),
        name: getRegistrantName(registration),
        // A bank debit in progress is not owed: the line shows `processing`,
        // and neither "Owing only" nor its total counts it. Nor is the price
        // of a place a waitlisted registration does not hold.
        owing:
          registration.payment?.status === 'processing' ||
          registration.status === 'waitlisted'
            ? 0
            : Math.max(
                0,
                (registration.payment?.amountAgreed ?? 0) -
                  (registration.payment?.amountPaid ?? 0),
              ),
        party: getAttendees(registration)
          .filter((attendee) => !attendee.registrant)
          .map(({ accountName, minor, name }) => ({
            accountName,
            minor,
            name,
          })),
        paymentStatus: registration.payment?.status ?? 'none',
        reported: parseReported(registration.payment?.report),
        sessions: (registration.sessions ?? []).map(
          (session) => session.session,
        ),
        status: registration.status,
      }
    },
  )
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}
