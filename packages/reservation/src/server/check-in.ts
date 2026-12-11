import {
  APIError,
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import {
  formatAmount,
  isCounterPaymentMethod,
  paymentReferenceRequired,
  type CounterPaymentMethod,
} from '@pravahaone/payload-payment/lib'
import { formattingLocale, idOf, siteCountryOf } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import { checkInGuestsAnywhere, checkInGuestsAt } from '../access/predicates'
import { checkInOpensAt } from '../lib/check-in'
import { currencyOf, reservationOptions } from '../options'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration, User } from '../types'
import { keepingContext } from './keeping-context'
import { withPaymentEntry } from './ledger'
import { confirmWaitingRegistration, lockRegistrationToSettle } from './vouch'

/** The attendee id of the registrant themselves, beside the party rows' own ids. */
export const REGISTRANT = 'registrant'

/** One person a registration brings: the registrant, or a party row. */
export type Attendee = {
  /** The name of the account a party row links to, for staff; none for the registrant or an unlinked row. */
  accountName: null | string
  id: string
  /** A party row under the age an adult starts at. */
  minor: boolean
  name: string
  registrant: boolean
}

type CheckIn = NonNullable<Registration['checkIns']>[number]

/**
 * The name of the account a guest row links to, read at depth 1, for the
 * desk; none where the row links to none or the account was not read.
 */
export const accountNameOf = (account: unknown): null | string => {
  if (!account || typeof account !== 'object') return null
  const { familyName, givenName, name } = account as {
    familyName?: null | string
    givenName?: null | string
    name?: null | string
  }
  return (
    name?.trim() || [givenName, familyName].filter(Boolean).join(' ') || null
  )
}

/** The registrant's name as the desk reads it: the member's, or the hosted guest's. */
export const registrantName = (registration: Registration): string => {
  const member =
    typeof registration.customer === 'object' ? registration.customer : null
  if (member) return member.name || member.email || ''
  return [registration.guest?.honorific, registration.guest?.name]
    .filter(Boolean)
    .join(' ')
}

/**
 * Returns everyone a registration brings, the registrant first, in the order
 * the check-in desk lists them. A party member with no name, where the event
 * asks for numbers only, is named by the registrant and position: `Pat Doe +2`.
 */
export const attendeesOf = (registration: Registration): Attendee[] => {
  const registrant = registrantName(registration)
  return [
    {
      accountName: null,
      id: REGISTRANT,
      minor: false,
      name: registrant,
      registrant: true,
    },
    ...(registration.party ?? []).map((row, index) => ({
      accountName: accountNameOf(row.account),
      id: String(row.id),
      minor: row.ageGroup === 'minor',
      name: row.name || `${registrant} +${index + 1}`,
      registrant: false,
    })),
  ]
}

/**
 * How long before a session the desk may check people in for it, in
 * minutes: the event's own window, else the site's.
 */
export const checkInWindowAt = (payload: Payload, event: unknown): number => {
  const own =
    event && typeof event === 'object'
      ? (event as { checkInOpensMinutesBefore?: null | number })
          .checkInOpensMinutesBefore
      : undefined
  return typeof own === 'number'
    ? own
    : reservationOptions(payload).checkInOpensMinutesBefore
}

/** Whether a registration may be checked in: it holds its seats. */
const admissible = (registration: Pick<Registration, 'status'>): boolean =>
  registration.status === 'confirmed' || registration.status === 'attended'

/** The check-in row for one attendee at one session, when there is one. */
const checkInOf = (
  registration: Pick<Registration, 'checkIns'>,
  sessionId: string,
  attendeeId: string,
): CheckIn | undefined =>
  (registration.checkIns ?? []).find(
    (row) =>
      row.session === sessionId &&
      (row.partyMember ?? REGISTRANT) === attendeeId,
  )

/** The desk member making the request, or a refusal for anyone who does not work the desk. */
export const requireStaff = (req: PayloadRequest): User => {
  if (!req.user || !checkInGuestsAnywhere(req)) {
    throw refuse(
      403,
      'reservation.refusals.checkIn.staffOnly',
      'Only staff may check people in.',
    )
  }
  return req.user as User
}

const readRegistration = async (
  req: PayloadRequest,
  id: number | string,
): Promise<Registration> => {
  const registration = (await req.payload
    .findByID({
      collection: REGISTRATIONS_SLUG,
      id,
      depth: 1,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as null | Registration
  if (!registration) throw notFound()
  if (!(await checkInGuestsAt(req, registration.event))) throw notYourEvent()
  return registration
}

/** The desk of an event its holder does not work: named, since the desk knows the event. */
export const notYourEvent = () =>
  refuse(
    403,
    'reservation.refusals.checkIn.notYourEvent',
    'You may not check people in at this event.',
  )

const notFound = () =>
  refuse(
    404,
    'reservation.refusals.registrationNotFound',
    'Registration not found.',
  )

/**
 * A desk write on one registration, computed from a read made under the
 * registration's row lock, in a transaction of its own when the request
 * has none. Each write replaces an array whole (the check-ins, the ledger's
 * entries), so two desks, or a desk and the payments inbox, acting on one
 * registration at once take turns rather than the second dropping the
 * first's rows. Money (`settles`) takes the event's lock first when the
 * registration waits for a vouch, as the inbox does, since it may confirm.
 */
const onLockedRegistration = async <T>(
  req: PayloadRequest,
  id: number | string,
  write: (registration: Registration) => Promise<T>,
  { settles = false }: { settles?: boolean } = {},
): Promise<T> => {
  return withTransaction(req, async () => {
    await (
      settles
        ? lockRegistrationToSettle(req, id)
        : lockRow(req, { collection: REGISTRATIONS_SLUG, id })
    ).catch((error: unknown) => {
      throw error instanceof APIError && error.status === 404
        ? notFound()
        : error
    })
    const result = await write(await readRegistration(req, id))
    return result
  })
}

/**
 * Check attendees in for one session: a row per
 * person named, stamped with the moment and the staff member; a person
 * already checked in for that session is left as they are, so a second
 * scan for the late half of a party appends only the newcomers. The
 * registration must hold its seats (a waitlisted or cancelled one is
 * refused with its status, for the desk to say why), and the session
 * must be one it attends. The status becomes `attended` with the first
 * row (`deriveAttended`).
 */
export const checkInAttendees = async ({
  attendeeIds,
  id,
  req,
  sessionId,
}: {
  attendeeIds: readonly string[]
  id: number | string
  req: PayloadRequest
  sessionId: string
}): Promise<Registration> => {
  const staff = requireStaff(req)
  return onLockedRegistration(req, id, async (registration) => {
    if (!admissible(registration)) {
      throw refuse(
        409,
        'reservation.refusals.checkIn.noSeat',
        `This registration is ${registration.status}; it holds no seat to check in against.`,
      )
    }
    const attended = (registration.sessions ?? []).find(
      (session) => session.session === sessionId,
    )
    if (!attended) {
      throw refuse(
        400,
        'reservation.refusals.checkIn.notInSession',
        'This registration does not attend that session.',
      )
    }
    // The desk opens a session's check-in its window before the start.
    const minutes = checkInWindowAt(req.payload, registration.event)
    if (Date.now() < Date.parse(checkInOpensAt(attended.startTime, minutes))) {
      throw refuse(
        409,
        'reservation.refusals.checkIn.notOpenYet',
        `Check-in for this session opens ${minutes} minutes before it starts.`,
        { minutes },
      )
    }
    const attendees = attendeesOf(registration)
    const unknown = attendeeIds.some(
      (attendeeId) => !attendees.some((attendee) => attendee.id === attendeeId),
    )
    if (unknown) {
      throw refuse(
        400,
        'reservation.refusals.checkIn.nameNotOnRegistration',
        'One of the names is not on this registration.',
      )
    }
    const at = new Date().toISOString()
    const added = attendees
      .filter(
        (attendee) =>
          attendeeIds.includes(attendee.id) &&
          !checkInOf(registration, sessionId, attendee.id),
      )
      .map((attendee) => ({
        at,
        by: staff.id,
        name: attendee.name,
        partyMember: attendee.registrant ? null : attendee.id,
        session: sessionId,
      }))
    if (added.length === 0) return registration

    return (await keepingContext(req, () =>
      req.payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        data: {
          checkIns: [...bareRows(registration.checkIns), ...added],
        } as never,
        depth: 1,
        // The desk's own write, made after `requireStaff`: the rules that hold a
        // booking's owner to a cancellation and to the self-service windows are
        // not for it, and the desk's role is not one that looks after bookings.
        context: { checkInWrite: true },
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      }),
    )) as unknown as Registration
  })
}

/** Undo one check-in row: a tick made against the wrong name or session. */
export const undoCheckIn = async ({
  checkInId,
  id,
  req,
}: {
  checkInId: string
  id: number | string
  req: PayloadRequest
}): Promise<Registration> => {
  requireStaff(req)
  return onLockedRegistration(req, id, async (registration) => {
    const rows = bareRows(registration.checkIns)
    const kept = rows.filter((row) => String(row.id) !== checkInId)
    if (kept.length === rows.length) {
      throw refuse(
        404,
        'reservation.refusals.checkIn.checkInNotFound',
        'No such check-in on this registration.',
      )
    }
    return (await keepingContext(req, () =>
      req.payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        data: { checkIns: kept } as never,
        depth: 1,
        // The desk's own write, made after `requireStaff`: the rules that hold a
        // booking's owner to a cancellation and to the self-service windows are
        // not for it, and the desk's role is not one that looks after bookings.
        context: { checkInWrite: true },
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      }),
    )) as unknown as Registration
  })
}

/** Whether a string names a method the desk is offered. */
export const isCheckInPaymentMethod = isCounterPaymentMethod

/**
 * Money taken at the desk: an
 * entry in the booking's ledger with the method, the moment, the staff
 * member and a reference, which a check must have; the amount paid and
 * `payment.status` follow (`derivePaymentStatus`). A registration with
 * nothing owing is refused, as is an amount beyond what is owing, since the
 * desk is not a till for donations: the donate link is.
 *
 * A payment that settles a registration waiting for a vouch confirms it,
 * seats counted, as an allocation from the payments inbox does: the same
 * fact by another door. The desk member
 * is recorded as the one who stood behind it. If the event has filled
 * meanwhile, the money stays recorded and the registration goes to the
 * waitlist, for whoever looks after bookings to approve over capacity.
 * Money short of the whole confirms nothing.
 */
export const recordCheckInPayment = async ({
  amount,
  id,
  method,
  reference,
  req,
}: {
  /** In the smallest unit of the booking's currency. */
  amount: number
  id: number | string
  method: CounterPaymentMethod
  reference?: string
  req: PayloadRequest
}): Promise<Registration> => {
  const staff = requireStaff(req)
  return onLockedRegistration(
    req,
    id,
    async (registration) => {
      // Money is taken for a place held or waiting on its payment, never
      // for one cancelled or on the waitlist.
      if (
        registration.status === 'cancelled' ||
        registration.status === 'waitlisted'
      ) {
        throw refuse(
          409,
          'reservation.refusals.checkIn.noMoneyHere',
          'No payment can be recorded for a registration that is cancelled or waitlisted.',
        )
      }
      const agreed = registration.payment?.amountAgreed ?? 0
      const paid = registration.payment?.amountPaid ?? 0
      const owing = agreed - paid
      if (!Number.isInteger(amount) || amount <= 0) {
        throw refuse(
          400,
          'reservation.refusals.checkIn.amountInvalid',
          'The amount must be a whole number above zero.',
        )
      }
      if (paymentReferenceRequired(method) && !reference?.trim()) {
        throw refuse(
          400,
          'reservation.refusals.checkIn.checkNumberNeeded',
          'A check needs its number.',
        )
      }
      if (owing <= 0) {
        throw refuse(
          409,
          'reservation.refusals.checkIn.nothingOwing',
          'Nothing is owing on this registration.',
        )
      }
      // A bank debit in progress may still clear: taking the money at the
      // desk too would take it twice.
      if (registration.payment?.status === 'processing') {
        throw refuse(
          409,
          'reservation.refusals.paymentProcessing',
          'A payment for this registration is still being processed.',
        )
      }
      if (amount > owing) {
        // The message names no amount, since a refusal carries none; the
        // desk screen checks the amount first and says what is owed.
        throw refuse(
          400,
          'reservation.refusals.checkIn.moreThanOwing',
          `Only ${formatAmount(owing, currencyOf(registration.payment, req.payload), formattingLocale('en', siteCountryOf(req.payload)))} is owing on this registration; record no more than that.`,
        )
      }
      const written = (await req.payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        data: {
          payment: {
            entries: withPaymentEntry(registration.payment as never, {
              amount,
              enteredBy: staff.id,
              method,
              receivedAt: new Date().toISOString(),
              reference: reference?.trim() || null,
              source: 'staff',
            }),
          },
        } as never,
        depth: 0,
        // The desk's own write, made after `requireStaff`: the rules that hold a
        // booking's owner to a cancellation and to the self-service windows are
        // not for it, and the desk's role is not one that looks after bookings.
        context: { checkInWrite: true },
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      })) as unknown as Registration
      if (registration.status !== 'pending' || amount < owing) return written
      return confirmWaitingRegistration({
        id: registration.id,
        reason: `Paid in full at the desk: ${method}${reference?.trim() ? ` ${reference.trim()}` : ''}.`,
        req,
        waitlistIfFull: true,
      })
    },
    { settles: true },
  )
}

/**
 * Record at the desk that the guest accepted the event's waiver, for a
 * registration that came without one (made before the event had a waiver,
 * or by staff in the admin): the acceptance is stamped with the desk's
 * language and the staff member as its witness, as a walk-in's is. The desk
 * does this through its own door because its role reads and writes no
 * registration through the collection.
 */
export const recordCheckInWaiver = async ({
  id,
  locale,
  req,
}: {
  id: number | string
  locale: string
  req: PayloadRequest
}): Promise<Registration> => {
  requireStaff(req)
  const registration = await readRegistration(req, id)
  if (registration.status === 'cancelled') {
    throw refuse(
      409,
      'reservation.refusals.checkIn.registrationCancelled',
      'This registration is cancelled; register the guest again instead.',
    )
  }
  return (await keepingContext(req, () =>
    req.payload.update({
      collection: REGISTRATIONS_SLUG,
      id: registration.id,
      data: { waiver: { accepted: true, locale } },
      depth: 1,
      context: { checkInWrite: true },
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    }),
  )) as Registration
}

/** The rows as ids and values, for writing back: a populated `by` becomes its id. */
const bareRows = (rows: null | Registration['checkIns'] | undefined) =>
  (rows ?? []).map((row) => ({
    ...row,
    by: idOf(row.by) ?? null,
  }))
