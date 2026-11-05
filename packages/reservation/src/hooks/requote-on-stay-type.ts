import type { CollectionBeforeChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { nightsBetween, quote, type Pricing } from '../lib/pricing'
import { currencyOf } from '../options'
import { STAY_TYPES_SLUG } from '../slugs'
import type { Reservation, StayType } from '../types'

/**
 * A stay's price follows its type. A house with several stay types takes
 * a request on the first, and its coordinator settles which when
 * confirming; changing the type re-quotes the stay at the new type's
 * price, for the party and the nights. Only a fixed or free price is
 * quoted again: a chosen amount is the guest's, and a stay booked with an
 * event, one that stays without charge or one with money taken keeps what
 * it has, for staff to adjust by hand.
 */
export const requoteOnStayType: CollectionBeforeChangeHook<
  Reservation
> = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !data || !('service' in data)) return data
  const next = idOf(data.service)
  if (
    next === undefined ||
    String(next) === String(idOf(originalDoc?.service))
  ) {
    return data
  }
  if (originalDoc?.registration || originalDoc?.freeStay) return data
  const payment = { ...(originalDoc?.payment ?? {}), ...(data.payment ?? {}) }
  // Money taken, or a bank debit in flight that may still clear, keeps the
  // price it was paid against.
  if (
    (payment.amountPaid ?? 0) > 0 ||
    payment.stripeProcessingPaymentIntentId
  ) {
    return data
  }

  const type = (await req.payload.findByID({
    collection: STAY_TYPES_SLUG,
    depth: 0,
    disableErrors: true,
    id: next,
    overrideAccess: true,
    req,
  })) as null | StayType
  const pricing = (type?.pricing ?? null) as null | Pricing
  const mode = pricing?.mode ?? 'free'
  if (mode !== 'fixed' && mode !== 'free') return data

  const startTime = data.startTime ?? originalDoc?.startTime
  const endTime = data.endTime ?? originalDoc?.endTime
  if (!startTime || !endTime) return data
  const amountAgreed = quote(pricing, {
    chosen: null,
    guestCount: data.guestCount ?? originalDoc?.guestCount ?? 1,
    nights: nightsBetween(startTime, endTime),
  })
  return {
    ...data,
    payment: {
      ...payment,
      amountAgreed,
      currency: pricing?.currency ?? currencyOf(payment, req.payload),
      settlement:
        amountAgreed > 0 ? (pricing?.settlement ?? 'on-arrival') : null,
    },
  }
}
