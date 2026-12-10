import type { PayloadRequest } from 'payload'

import type {
  RefundableRecord,
  RefundRegistration,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { formattingLocale, siteCountryOf } from '@pravahaone/shared'

import { currencyOf } from '../options'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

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
  paymentIntent: string,
): Promise<RefundableRecord[]> => {
  const records: RefundableRecord[] = []
  for (const { collection, noun } of BOOKINGS) {
    // A site without stays has no stays to have paid for.
    if (!(collection in req.payload.collections)) continue
    const { docs } = await req.payload.find({
      collection,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: { 'payment.entries.reference': { equals: paymentIntent } },
    })
    for (const booking of docs as Booking[]) {
      // The array query matches the booking; what this payment paid toward
      // it is the entries that name the payment.
      const amount = (booking.payment?.entries ?? [])
        .filter((entry) => entry.reference === paymentIntent)
        .reduce((sum, entry) => sum + entry.amount, 0)
      records.push({
        amount,
        collection,
        doc: String(booking.id),
        label: `${noun} ${booking.publicId ?? booking.id} (${formatAmount(amount, currencyOf(booking.payment, req.payload), formattingLocale('en', siteCountryOf(req.payload)))} paid toward it)`,
      })
    }
  }
  return records
}

/**
 * How bookings meet refunds: a booking's ledger
 * names the payments made toward it, so a refund of one is found; but
 * whether a refunded booking still stands, is cancelled or was refunded
 * as a kindness is the organization's call, so a booking is never marked,
 * and every refund of one is raised in the payments inbox for a person.
 */
export const reservationRefunds: RefundRegistration = {
  find: ({ paymentIntent, req }) => bookingsPaidBy(req, paymentIntent),
  owner: 'reservation',
}
