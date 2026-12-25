// server-strings: staff — the payments inbox is worked from the admin panel,
// by those who may work it
import {
  APIError,
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
  type Where,
} from 'payload'

import {
  getEntrySource,
  type AllocationCandidate,
  type AllocationTarget,
  type ReportHooks,
} from '@pravahaone/payload-payment'
import {
  getAttachWindow,
  normalizePaymentEntries,
  formatAmount,
  type PaymentEntry,
} from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'

import { canManageBookings } from '../access/predicates'
import { sendRegistrationEmail } from '../email/registration'
import { sendStayEmail } from '../email/stay'
import { getCurrency } from '../options'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Reservation, Registration } from '../types'
import { addPaymentEntry } from './ledger'
import { buildSkipHooksContext } from './skip-hooks'
import { confirmWaitingRegistration, lockRegistrationToSettle } from './vouch'

type BookingCollection = typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG
type Booking = Reservation | Registration

/** The payments inbox's keys for the two kinds of booking. */
export const REGISTRATIONS_TARGET = 'reservation.registrations'
export const STAYS_TARGET = 'reservation.stays'

const day = (value: null | string | undefined): string =>
  value ? value.slice(0, 10) : ''

const owingOn = (booking: Booking): number =>
  (booking.payment?.amountAgreed ?? 0) - (booking.payment?.amountPaid ?? 0)

/** Returns the label a person reads to tell one booking from the next. */
const getBookingLabel = (
  collection: BookingCollection,
  booking: Booking,
): string => {
  if (collection === REGISTRATIONS_SLUG) {
    const registration = booking as Registration
    const title =
      typeof registration.event === 'object' && registration.event
        ? registration.event.title
        : 'Event'
    const session = registration.sessions?.[0]
    return `${title}, ${day(session?.firstDay ?? session?.startTime)}`
  }
  const stay = booking as Reservation
  return `Stay ${day(stay.startTime)} to ${day(stay.endTime)}`
}

/** Returns whether a booking is in the currency a payment came in. */
const convertToCurrency = (
  booking: Booking,
  payment: { currency: string },
  payload: Payload,
): boolean =>
  getCurrency(booking.payment, payload).toLowerCase() ===
  payment.currency.toLowerCase()

/**
 * Reads every booking a payment could be for, newest first, in the payment's
 * currency only: an amount in another currency is not this one, whatever the
 * digits. Reads them whole, since the caller picks among them by what they
 * still owe, which a query cannot filter on.
 */
const getBookingsForPayment = async (
  payload: Payload,
  req: PayloadRequest,
  collection: BookingCollection,
  where: Where[],
  payment: { currency: string },
): Promise<Booking[]> =>
  (
    (
      await payload.find({
        collection,
        depth: 1,
        limit: 0,
        pagination: false,
        overrideAccess: true,
        req,
        sort: '-createdAt',
        where: { and: [{ status: { not_equals: 'cancelled' } }, ...where] },
      })
    ).docs as Booking[]
  ).filter((booking) => convertToCurrency(booking, payment, payload))

/**
 * The query for a booking still waiting on its member: money owed, or a payment
 * they reported.
 */
const OPEN: Where = { 'payment.status': { in: ['due', 'reported'] } }

/**
 * Returns the payment report hooks of a collection: a member may report paying
 * toward a booking of theirs paid on arrival that holds or awaits its place (a
 * registration confirmed or waiting for a vouch, a confirmed stay), for what it
 * still owes. The booking's status is `reported` while the report is open.
 */
const bookingReports = (collection: BookingCollection): ReportHooks => ({
  mark: async ({ doc, payload, report, req }) => {
    // The payment group is written back whole, so it is written under the
    // booking's lock, and a desk recording money at the same moment waits.
    await lockRow(req, { collection, id: doc })
    await payload.update({
      collection,
      id: doc,
      context: { skipLinkedStay: true, ...buildSkipHooksContext(collection) },
      data: { payment: { report } } as never,
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
  },
  open: async ({ doc, member, payload, req }) => {
    if (!doc) return null
    const booking = (await payload.findByID({
      collection,
      depth: 1,
      disableErrors: true,
      id: doc,
      overrideAccess: true,
      req,
    })) as Booking | null
    const holds =
      collection === REGISTRATIONS_SLUG
        ? booking?.status === 'confirmed' || booking?.status === 'pending'
        : booking?.status === 'confirmed'
    if (
      !booking ||
      !holds ||
      booking.payment?.settlement !== 'on-arrival' ||
      String(getId(booking.customer)) !== String(member)
    ) {
      return null
    }
    return {
      currency: getCurrency(booking.payment, payload),
      label: getBookingLabel(collection, booking),
      owing: booking.payment.status === 'processing' ? 0 : owingOn(booking),
    }
  },
  purpose: 'bookings',
})

/**
 * Returns a booking collection as a target an incoming payment can be allocated
 * to. For a payer known to be a member, it suggests what they still owe and any
 * payment staff already entered on one of their bookings for the same method
 * and amount within a few days (attaching it adds no entry). For an unknown
 * payer, it suggests the bookings whose amount due is exactly this amount.
 * Allocating adds a payment entry, so the amount paid and the status follow as
 * for every other entry.
 */
const bookingTarget = ({
  collection,
  key,
  label,
}: {
  collection: BookingCollection
  key: string
  label: string
}): AllocationTarget => ({
  key,
  label,
  // Whoever manages bookings may confirm a payment for one.
  allowed: canManageBookings,
  reports: bookingReports(collection),

  suggest: async ({ isAllocated, member, payload, payment, req }) => {
    const candidates: AllocationCandidate[] = []

    if (!member) {
      const open = await getBookingsForPayment(
        payload,
        req,
        collection,
        [
          OPEN,
          { 'payment.amountAgreed': { greater_than_equal: payment.amount } },
        ],
        payment,
      )
      for (const booking of open
        .filter((candidate) => owingOn(candidate) === payment.amount)
        .slice(0, 5)) {
        const customer = booking.customer
        candidates.push({
          amount: payment.amount,
          doc: String(booking.id),
          kind: 'settle',
          label: getBookingLabel(collection, booking),
          member: getId(customer),
          owing: payment.amount,
          target: key,
          why: 'amount',
        })
      }
      return candidates
    }

    const theirs = await getBookingsForPayment(
      payload,
      req,
      collection,
      [{ customer: { equals: member } }],
      payment,
    )
    const { from, until } = getAttachWindow(payment.receivedAt)
    for (const booking of theirs) {
      for (const entry of booking.payment?.entries ?? []) {
        if (
          !entry.id ||
          entry.source !== 'staff' ||
          entry.method !== payment.method ||
          entry.amount !== payment.amount ||
          !entry.receivedAt ||
          entry.receivedAt < from ||
          entry.receivedAt > until ||
          (await isAllocated(collection, booking.id, entry.id))
        ) {
          continue
        }
        candidates.push({
          amount: payment.amount,
          doc: String(booking.id),
          entry: entry.id,
          kind: 'attach',
          label: `${getBookingLabel(collection, booking)}: ${formatAmount(entry.amount, booking.payment?.currency ?? payment.currency, getFormattingLocale('en', getSiteCountry(payload)))} entered ${day(entry.receivedAt)}`,
          member,
          target: key,
          why: 'member',
        })
      }
    }
    for (const booking of theirs) {
      const owing = owingOn(booking)
      const status = booking.payment?.status
      if ((status !== 'due' && status !== 'reported') || owing <= 0) continue
      candidates.push({
        amount: Math.min(owing, payment.amount),
        doc: String(booking.id),
        kind: 'settle',
        label: getBookingLabel(collection, booking),
        member,
        owing,
        target: key,
        why: 'member',
      })
    }
    return candidates
  },

  allocate: async ({ part, payload, payment, req }) => {
    if (!part.doc) throw new APIError('Which booking is it?', 400)
    // The payment entries are written back whole, so the booking is read
    // under its lock in the allocation's transaction, and a desk recording
    // money at the same moment waits instead of losing an entry. A
    // registration waiting for a vouch has its event locked first, as the
    // payment may confirm it.
    if (collection === REGISTRATIONS_SLUG) {
      await lockRegistrationToSettle(req, part.doc)
    } else {
      await lockRow(req, { collection, id: part.doc })
    }
    const booking = (await payload.findByID({
      collection,
      id: part.doc,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Booking
    if (!convertToCurrency(booking, payment, payload)) {
      throw new APIError(
        `This payment is in ${payment.currency.toUpperCase()}; the booking is in ${getCurrency(booking.payment, payload).toUpperCase()}.`,
        400,
      )
    }
    const entries = (booking.payment?.entries ?? []) as PaymentEntry[]

    if (part.kind === 'attach') {
      const entry = entries.find((candidate) => candidate.id === part.entry)
      if (!entry) throw new APIError('Which payment on it?', 400)
      if (entry.amount !== part.amount) {
        throw new APIError(
          'The payment typed in is for another amount; correct it first, or settle the booking with this one.',
          400,
        )
      }
      if (!entry.reference && payment.reference) {
        await payload.update({
          collection,
          id: booking.id,
          context: buildSkipHooksContext(collection),
          data: {
            payment: {
              // An array field is replaced whole, so every entry goes back.
              entries: normalizePaymentEntries(entries).map((candidate) =>
                candidate.id === entry.id
                  ? { ...candidate, reference: payment.reference }
                  : candidate,
              ),
            },
          } as never,
          depth: 0,
          overrideAccess: true,
          req: isolateObjectProperty(req, 'context'),
        })
      }
      return { collection, doc: String(booking.id), entry: entry.id! }
    }

    if (part.kind !== 'settle') {
      throw new APIError('A booking is settled or attached to.', 400)
    }
    // A bank debit in progress may still clear, so allocating beside it
    // would take the money twice. A suggestion may be out of date, so the
    // booking is read again here, under its lock.
    if (booking.payment?.status === 'processing') {
      throw new APIError(
        'A payment for this booking is still being processed.',
        409,
      )
    }
    const owing = owingOn(booking)
    if (part.amount > owing) {
      throw new APIError(
        owing <= 0
          ? 'Nothing is owing on this booking.'
          : `Only ${formatAmount(owing, booking.payment?.currency ?? payment.currency, getFormattingLocale('en', getSiteCountry(payload)))} is owing on this booking; put the rest elsewhere.`,
        400,
      )
    }
    const updated = (await payload.update({
      collection,
      id: booking.id,
      data: {
        payment: {
          entries: addPaymentEntry(booking.payment as never, {
            amount: part.amount,
            // Who confirmed it; the money came through the payment's source,
            // or to a person receiving what the member reported.
            enteredBy: req.user?.id ?? null,
            method: payment.method,
            receivedAt: payment.receivedAt,
            reference: payment.reference ?? null,
            source: getEntrySource(payment),
          }),
        },
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Booking
    // A registration waiting for a vouch is confirmed by the payment that
    // pays it, seats counted: if the event has filled meanwhile the whole
    // allocation is refused, and staff waitlist it or approve it over
    // capacity before allocating again.
    if (
      collection === REGISTRATIONS_SLUG &&
      updated.status === 'pending' &&
      owingOn(updated) <= 0
    ) {
      await confirmWaitingRegistration({
        id: updated.id,
        reason: `Paid in full: ${payment.method}${payment.reference ? ` ${payment.reference}` : ''}, allocated from the payments inbox.`,
        req,
      })
    }
    const written = updated.payment?.entries?.at(-1)
    return {
      collection,
      doc: String(booking.id),
      entry: written?.id ?? undefined,
    }
  },
  // A payment the bank voided after it was allocated is reversed like a
  // returned debit: the booking owes again and keeps its place, and the
  // guest is told the payment did not go through.
  reverse: async ({ part, payload, req }) => {
    await lockRow(req, { collection, id: part.doc })
    const booking = (await payload.findByID({
      collection,
      depth: 0,
      disableErrors: true,
      id: part.doc,
      overrideAccess: true,
      req,
    })) as Booking | null
    const entries = (booking?.payment?.entries ?? []) as PaymentEntry[]
    if (!booking || !entries.some((entry) => entry.id === part.entry)) {
      return false
    }
    await payload.update({
      collection,
      id: booking.id,
      data: {
        payment: {
          // An array field is replaced whole, so every other entry goes back.
          entries: normalizePaymentEntries(entries).filter(
            (entry) => entry.id !== part.entry,
          ),
        },
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const doc = (await payload.findByID({
      collection,
      depth: 1,
      id: booking.id,
      overrideAccess: true,
      req,
    })) as Reservation | Registration
    if (doc.status === 'cancelled') return { told: false }
    if (collection === REGISTRATIONS_SLUG) {
      await sendRegistrationEmail({
        kind: 'paymentFailed',
        payload,
        req,
        registration: doc as Registration,
      })
    } else {
      await sendStayEmail({
        kind: 'paymentFailed',
        payload,
        req,
        reservation: doc as Reservation,
      })
    }
    return { told: true }
  },
})

/** The targets the plugin lets an incoming payment be allocated to. */
export const reservationAllocationTargets: AllocationTarget[] = [
  bookingTarget({
    collection: REGISTRATIONS_SLUG,
    key: REGISTRATIONS_TARGET,
    label: 'Event registrations',
  }),
  bookingTarget({
    collection: RESERVATIONS_SLUG,
    key: STAYS_TARGET,
    label: 'Stays',
  }),
]
