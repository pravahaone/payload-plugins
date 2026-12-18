import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import {
  countNights,
  PricingError,
  quoteBooking,
  getUnitMultiplier,
  type Pricing,
} from '../lib/pricing'
import { getCurrency } from '../options'
import { getEventTimezone } from '../server/time-zone'
import { STAY_TYPES_SLUG } from '../slugs'
import type { Reservation, StayType } from '../types'

const CHOSEN = new Set(['sliding', 'suggested'])

/**
 * Quotes a stay again when what its price depends on changes: its stay type (a
 * house with several takes a request on the first, and its coordinator
 * chooses), its nights or its party. A price the guest chooses keeps their
 * amount per unit, read back from the amount agreed; a new type of that kind is
 * quoted at its minimum.
 *
 * A stay booked with an event, a free stay, a stay with a staff discount, and
 * one with money taken or in progress keep their amount, for staff to adjust.
 */
export const requoteStay: CollectionBeforeChangeHook<Reservation> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || !data || !originalDoc) return data
  const typeId = getId(data.service ?? originalDoc.service)
  const typeChanged =
    'service' in data &&
    String(getId(data.service)) !== String(getId(originalDoc.service))
  const startTime = data.startTime ?? originalDoc.startTime
  const endTime = data.endTime ?? originalDoc.endTime
  if (typeId === undefined || !startTime || !endTime || !originalDoc.endTime)
    return data
  const zone = await getEventTimezone(
    req.payload,
    { location: data.location ?? originalDoc.location },
    req,
  )
  const nights = countNights(startTime, endTime, zone)
  const before = countNights(originalDoc.startTime, originalDoc.endTime, zone)
  const guestCount = data.guestCount ?? originalDoc.guestCount ?? 1
  const guestsBefore = originalDoc.guestCount ?? 1
  if (!typeChanged && nights === before && guestCount === guestsBefore)
    return data
  if (originalDoc.registration || originalDoc.freeStay) return data
  const payment = { ...(originalDoc.payment ?? {}), ...(data.payment ?? {}) }
  // Money taken, a bank debit that may still clear, or a staff discount
  // keeps the current price.
  if (
    (payment.amountPaid ?? 0) > 0 ||
    payment.processingPaymentId ||
    payment.discountReason
  ) {
    return data
  }

  const type = (await req.payload.findByID({
    collection: STAY_TYPES_SLUG,
    depth: 0,
    disableErrors: true,
    id: typeId,
    overrideAccess: true,
    req,
  })) as null | StayType
  const pricing = (type?.pricing ?? null) as null | Pricing
  let chosen: null | number = null
  if (CHOSEN.has(pricing?.mode ?? 'free')) {
    if (typeChanged) {
      chosen = pricing?.minimum ?? 0
    } else {
      const unitsBefore = getUnitMultiplier(pricing?.unit, {
        guestCount: guestsBefore,
        nights: before,
      })
      const agreed = payment.amountAgreed ?? 0
      // An amount that no longer divides evenly is left for staff to revisit.
      if (unitsBefore <= 0 || agreed % unitsBefore !== 0) return data
      chosen = agreed / unitsBefore
    }
  }
  let amountAgreed: number
  try {
    amountAgreed = quoteBooking(pricing, { chosen, guestCount, nights })
  } catch (error) {
    if (error instanceof PricingError) return data
    throw error
  }
  return {
    ...data,
    payment: {
      ...payment,
      amountAgreed,
      currency: pricing?.currency ?? getCurrency(payment, req.payload),
      settlement:
        amountAgreed > 0 ? (pricing?.settlement ?? 'on-arrival') : null,
    },
  }
}
