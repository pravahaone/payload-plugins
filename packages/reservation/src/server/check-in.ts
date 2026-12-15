import {
  APIError,
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import {
  formatAmount,
  isCounterPaymentMethod,
  isPaymentReferenceRequired,
  type CounterPaymentMethod,
} from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  canCheckInGuestsAnywhere,
  canCheckInGuestsAt,
} from '../access/predicates'
import { getCheckInOpenTime } from '../lib/check-in'
import { getCurrency, getReservationOptions } from '../options'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration, User } from '../types'
import { addPaymentEntry } from './ledger'
import { confirmWaitingRegistration, lockRegistrationToSettle } from './vouch'

/**
 * The attendee id of the registrant themselves, beside the party members' own
 * ids.
 */
export const REGISTRANT = 'registrant'

/** One person a registration brings: the registrant, or a party member. */
export type Attendee = {
  /**
   * The name of the account a party member links to, for staff; none for the
   * registrant or an unlinked party member.
   */
  accountName: null | string
  id: string
  /** Whether the person is under the age of majority. */
  minor: boolean
  name: string
  registrant: boolean
}

type CheckIn = NonNullable<Registration['checkIns']>[number]

/**
 * Returns the name of the account a party member links to, read at depth 1, for
 * the check-in desk; `null` where it links to none or the account was not read.
 */
export const getAccountName = (account: unknown): null | string => {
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

/**
 * Returns the registrant's name as the check-in desk reads it: the member's, or
 * the hosted guest's.
 */
export const getRegistrantName = (registration: Registration): string => {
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
export const getAttendees = (registration: Registration): Attendee[] => {
  const registrant = getRegistrantName(registration)
  return [
    {
      accountName: null,
      id: REGISTRANT,
      minor: false,
      name: registrant,
      registrant: true,
    },
    ...(registration.party ?? []).map((row, index) => ({
      accountName: getAccountName(row.account),
      id: String(row.id),
      minor: row.ageGroup === 'minor',
      name: row.name || `${registrant} +${index + 1}`,
      registrant: false,
    })),
  ]
}

/**
 * Returns how long before a session the desk may check people in for it, in
 * minutes: the event's own window, else the plugin's
 * `checkInOpensMinutesBefore`.
 */
export const getCheckInWindow = (payload: Payload, event: unknown): number => {
  const own =
    event && typeof event === 'object'
      ? (event as { checkInOpensMinutesBefore?: null | number })
          .checkInOpensMinutesBefore
      : undefined
  return typeof own === 'number'
    ? own
    : getReservationOptions(payload).checkInOpensMinutesBefore
}

/**
 * Returns whether a registration may be checked in, which it may while it holds
 * its seats.
 */
const admissible = (registration: Pick<Registration, 'status'>): boolean =>
  registration.status === 'confirmed' || registration.status === 'attended'

/** Returns the check-in of one attendee at one session, when there is one. */
const findCheckInRow = (
  registration: Pick<Registration, 'checkIns'>,
  sessionId: string,
  attendeeId: string,
): CheckIn | undefined =>
  (registration.checkIns ?? []).find(
    (row) =>
      row.session === sessionId &&
      (row.partyMember ?? REGISTRANT) === attendeeId,
  )

/**
 * Returns the check-in staff member making the request; throws for anyone who
 * does not work a check-in desk.
 */
export const requireStaff = (req: PayloadRequest): User => {
  if (!req.user || !canCheckInGuestsAnywhere(req)) {
    throw createRefusalError(
      403,
      'reservation.refusals.checkIn.staffOnly',
      'Only staff may check people in.',
    )
  }
  return req.user as User
}

const getRegistration = async (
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
  if (!(await canCheckInGuestsAt(req, registration.event)))
    throw createNotYourEventError()
  return registration
}

/**
 * Creates the refusal for a check-in desk at an event the user does not work,
 * which names the event, since the desk already knows it.
 */
export const createNotYourEventError = () =>
  createRefusalError(
    403,
    'reservation.refusals.checkIn.notYourEvent',
    'You may not check people in at this event.',
  )

const notFound = () =>
  createRefusalError(
    404,
    'reservation.refusals.registrationNotFound',
    'Registration not found.',
  )

/**
 * Runs a check-in desk write on one registration, from a read made under the
 * registration's lock, in its own transaction when the request has none. Each
 * write replaces an array whole (the check-ins, the payment entries), so two
 * desks, or a desk and the payments inbox, acting on one registration at once
 * take turns instead of the second dropping the first's entries. A payment
 * (`settles`) locks the event first when the registration waits for a vouch, as
 * the inbox does, since it may confirm it.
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
    const result = await write(await getRegistration(req, id))
    return result
  })
}

/**
 * Checks attendees in for one session: a check-in per person named, with the
 * time and the staff member. A person already checked in for that session is
 * left as is, so a second scan for the late half of a party adds only the
 * newcomers. The registration must hold its seats (a waitlisted or cancelled
 * one is refused with its status, for the desk to say why), and the session
 * must be one it attends. The status becomes `attended` with the first check-in
 * (`setAttended`).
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
      throw createRefusalError(
        409,
        'reservation.refusals.checkIn.noSeat',
        `This registration is ${registration.status}; it holds no seat to check in against.`,
      )
    }
    const attended = (registration.sessions ?? []).find(
      (session) => session.session === sessionId,
    )
    if (!attended) {
      throw createRefusalError(
        400,
        'reservation.refusals.checkIn.notInSession',
        'This registration does not attend that session.',
      )
    }
    // The desk opens a session's check-in its window before the start.
    const minutes = getCheckInWindow(req.payload, registration.event)
    if (
      Date.now() < Date.parse(getCheckInOpenTime(attended.startTime, minutes))
    ) {
      throw createRefusalError(
        409,
        'reservation.refusals.checkIn.notOpenYet',
        `Check-in for this session opens ${minutes} minutes before it starts.`,
        { minutes },
      )
    }
    const attendees = getAttendees(registration)
    const unknown = attendeeIds.some(
      (attendeeId) => !attendees.some((attendee) => attendee.id === attendeeId),
    )
    if (unknown) {
      throw createRefusalError(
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
          !findCheckInRow(registration, sessionId, attendee.id),
      )
      .map((attendee) => ({
        at,
        by: staff.id,
        name: attendee.name,
        partyMember: attendee.registrant ? null : attendee.id,
        session: sessionId,
      }))
    if (added.length === 0) return registration

    return (await req.payload.update({
      collection: REGISTRATIONS_SLUG,
      id: registration.id,
      data: {
        checkIns: [...bareRows(registration.checkIns), ...added],
      } as never,
      depth: 1,
      // The desk's own write, made after `requireStaff`: the owner's
      // cancellation and self-service rules do not apply to it.
      context: { checkInWrite: true },
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })) as unknown as Registration
  })
}

/** Undoes one check-in, made against the wrong name or session. */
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
      throw createRefusalError(
        404,
        'reservation.refusals.checkIn.checkInNotFound',
        'No such check-in on this registration.',
      )
    }
    return (await req.payload.update({
      collection: REGISTRATIONS_SLUG,
      id: registration.id,
      data: { checkIns: kept } as never,
      depth: 1,
      // The desk's own write, made after `requireStaff`: the owner's
      // cancellation and self-service rules do not apply to it.
      context: { checkInWrite: true },
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })) as unknown as Registration
  })
}

/** Returns whether a string names a payment method the desk offers. */
export const isCheckInPaymentMethod = isCounterPaymentMethod

/**
 * Records money taken at the check-in desk: a payment entry with the method,
 * the time, the staff member and a reference, which a check must have; the
 * amount paid and `payment.status` follow (`setPaymentStatus`). A registration
 * with nothing owed is refused, as is an amount above what is owed, since the
 * desk takes no donations; the donate link does.
 *
 * A payment of the whole amount owed on a registration waiting for a vouch
 * confirms it, seats counted, as an allocation from the payments inbox does,
 * with the staff member recorded as vouching. If the event has filled
 * meanwhile, the money stays recorded and the registration is waitlisted, for
 * whoever manages bookings to approve over capacity.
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
      // Money is taken for a place held or waiting for its payment, never for
      // one cancelled or on the waitlist.
      if (
        registration.status === 'cancelled' ||
        registration.status === 'waitlisted'
      ) {
        throw createRefusalError(
          409,
          'reservation.refusals.checkIn.noMoneyHere',
          'No payment can be recorded for a registration that is cancelled or waitlisted.',
        )
      }
      const agreed = registration.payment?.amountAgreed ?? 0
      const paid = registration.payment?.amountPaid ?? 0
      const owing = agreed - paid
      if (!Number.isInteger(amount) || amount <= 0) {
        throw createRefusalError(
          400,
          'reservation.refusals.checkIn.amountInvalid',
          'The amount must be a whole number above zero.',
        )
      }
      if (isPaymentReferenceRequired(method) && !reference?.trim()) {
        throw createRefusalError(
          400,
          'reservation.refusals.checkIn.checkNumberNeeded',
          'A check needs its number.',
        )
      }
      if (owing <= 0) {
        throw createRefusalError(
          409,
          'reservation.refusals.checkIn.nothingOwing',
          'Nothing is owing on this registration.',
        )
      }
      // A bank debit in progress may still clear: taking the money at the
      // desk too would take it twice.
      if (registration.payment?.status === 'processing') {
        throw createRefusalError(
          409,
          'reservation.refusals.paymentProcessing',
          'A payment for this registration is still being processed.',
        )
      }
      if (amount > owing) {
        // The message names no amount, since a refusal carries none; the
        // desk screen checks the amount first and says what is owed.
        throw createRefusalError(
          400,
          'reservation.refusals.checkIn.moreThanOwing',
          `Only ${formatAmount(owing, getCurrency(registration.payment, req.payload), getFormattingLocale('en', getSiteCountry(req.payload)))} is owing on this registration; record no more than that.`,
        )
      }
      const written = (await req.payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        data: {
          payment: {
            entries: addPaymentEntry(registration.payment as never, {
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
        // The desk's own write, made after `requireStaff`: the owner's
        // cancellation and self-service rules do not apply to it.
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
 * Records at the check-in desk that the guest accepted the event's waiver, for
 * a registration made without one (before the event had a waiver, or by staff
 * in the admin panel), with the desk's language and the staff member as its
 * witness, as for a walk-in. The desk uses its own endpoint because check-in
 * staff read and write no registration through the collection.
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
  const registration = await getRegistration(req, id)
  if (registration.status === 'cancelled') {
    throw createRefusalError(
      409,
      'reservation.refusals.checkIn.registrationCancelled',
      'This registration is cancelled; register the guest again instead.',
    )
  }
  return (await req.payload.update({
    collection: REGISTRATIONS_SLUG,
    id: registration.id,
    data: { waiver: { accepted: true, locale } },
    depth: 1,
    context: { checkInWrite: true },
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })) as Registration
}

/**
 * Returns the check-ins as ids and values, for writing back: a populated `by`
 * becomes its id.
 */
const bareRows = (rows: null | Registration['checkIns'] | undefined) =>
  (rows ?? []).map((row) => ({
    ...row,
    by: getId(row.by) ?? null,
  }))
