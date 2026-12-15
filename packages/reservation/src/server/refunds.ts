import type { PayloadRequest } from 'payload'

import type {
  PaymentDispute,
  RefundableRecord,
  RefundRegistration,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import { withTransaction } from '@pravahaone/shared/payload'

import { sendDisputeNotice } from '../email/dispute-notice'
import { getCurrency } from '../options'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Reservation, Registration } from '../types'
import { getStaffRecipients } from './get-staff-recipients'

type Booking = {
  id: number | string
  payment?: {
    currency?: null | string
    entries?: { amount: number; reference?: null | string }[] | null
  } | null
  publicId?: null | string
}

const BOOKINGS = [
  { collection: REGISTRATIONS_SLUG, noun: 'Registration' },
  { collection: RESERVATIONS_SLUG, noun: 'Stay' },
] as const

const bookingsPaidBy = async (
  req: PayloadRequest,
  paymentId: string,
): Promise<RefundableRecord[]> => {
  const records: RefundableRecord[] = []
  for (const { collection, noun } of BOOKINGS) {
    // An app without stays has no stays collection.
    if (!(collection in req.payload.collections)) continue
    const { docs } = await req.payload.find({
      collection,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: { 'payment.entries.reference': { equals: paymentId } },
    })
    for (const booking of docs as Booking[]) {
      // The query matches the booking; what this payment paid toward it is
      // the sum of the entries that name the payment.
      const amount = (booking.payment?.entries ?? [])
        .filter((entry) => entry.reference === paymentId)
        .reduce((sum, entry) => sum + entry.amount, 0)
      records.push({
        amount,
        collection,
        doc: String(booking.id),
        label: `${noun} ${booking.publicId ?? booking.id} (${formatAmount(amount, getCurrency(booking.payment, req.payload), getFormattingLocale('en', getSiteCountry(req.payload)))} paid toward it)`,
      })
    }
  }
  return records
}

/**
 * Returns a booking's guest as staff read it: the member's name, else the
 * hosted guest's.
 */
const getGuestName = (booking: Reservation | Registration): string => {
  const member =
    typeof booking.customer === 'object' && booking.customer
      ? booking.customer
      : null
  if (member) return member.name || member.email
  return (
    [booking.guest?.honorific, booking.guest?.name].filter(Boolean).join(' ') ||
    'A guest'
  )
}

/**
 * Tells a booking's staff of a dispute of a payment made toward it, opened or
 * settled: for a registration, whom `notify.bookings` returns for its event's
 * location; for a stay, whom `notify.stays` returns for its location. The
 * booking does not change. The email waits in the mail queue for the commit of
 * the write the dispute was raised in. A failure is logged, never thrown: the
 * payments inbox already holds the dispute, and Stripe is answered anyway.
 */
const tellStaffOfDispute = async ({
  dispute,
  inbox,
  record,
  req,
  step,
}: {
  dispute: PaymentDispute
  inbox: number | string
  record: RefundableRecord
  req: PayloadRequest
  step: 'created' | 'lost' | 'won'
}): Promise<void> => {
  const { payload } = req
  await withTransaction(req, async () => {
    const isStay = record.collection === RESERVATIONS_SLUG
    // At depth 2 for a registration: its event, and the event's location.
    const booking = (await payload.findByID({
      collection: isStay ? RESERVATIONS_SLUG : REGISTRATIONS_SLUG,
      depth: isStay ? 1 : 2,
      id: record.doc,
      overrideAccess: true,
      req,
    })) as Reservation | Registration
    const guestName = getGuestName(booking)
    const held = isStay ? null : (booking as Registration).event
    const event = typeof held === 'object' ? held : null
    const location = isStay
      ? (booking as Reservation).location
      : event?.location
    const where =
      typeof location === 'object' && location ? location.name : 'its location'
    const title = event?.title ?? 'an event'
    await sendDisputeNotice({
      booking: {
        collection: record.collection,
        currency: getCurrency(booking.payment, payload),
        id: booking.id,
        noun: isStay ? 'stay' : 'registration',
        paid: record.amount,
        short: isStay ? `${guestName} at ${where}` : `${guestName}, ${title}`,
        what: isStay
          ? `${guestName}'s stay at ${where}`
          : `${guestName}'s registration for ${title}`,
      },
      dispute,
      inbox,
      payload,
      recipients: await getStaffRecipients({
        about: isStay ? 'stays' : 'bookings',
        locationId: getId(location),
        req,
      }),
      req,
      step,
    })
  }).catch((error: unknown) => {
    payload.logger.error({
      collection: record.collection,
      err: error,
      id: record.doc,
      msg: 'reservation: the notice to staff of a dispute was not sent',
      reference: dispute.id,
    })
  })
}

/**
 * The plugin's refund handling for the payment plugin. A booking's payment
 * entries name the payments made toward it, so a refund of one is found; but
 * whether a refunded booking still stands is the organization's decision, so
 * the booking is not changed and every refund is raised in the payments inbox
 * for a person. A dispute of a payment made toward a booking is told to that
 * booking's staff and changes nothing on it; the guest is not written to.
 */
export const reservationRefunds: RefundRegistration = {
  find: ({ paymentId, req }) => bookingsPaidBy(req, paymentId),
  owner: 'reservation',
  tellOfDispute: async ({ dispute, inbox, record, req, step }) => {
    await tellStaffOfDispute({ dispute, inbox, record, req, step })
  },
}
