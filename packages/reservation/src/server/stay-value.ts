import type { PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'

import { countNights, getStayValue, type PricingUnit } from '../lib/pricing'
import { STAY_TYPES_SLUG } from '../slugs'
import type { Reservation } from '../types'
import { getEventTimezone } from './time-zone'

/**
 * Returns a stay's fair value, for the receipt of a donation paid with it: its
 * stay type's value of a night over its nights and party (`getStayValue`).
 * `null` where the stay type gives no value or cannot be read.
 */
export const valueOfStay = async (
  req: PayloadRequest,
  stay: Pick<
    Reservation,
    'endTime' | 'guestCount' | 'location' | 'service' | 'startTime'
  >,
): Promise<null | number> => {
  const stayTypeId = getId(stay.service)
  if (stayTypeId === undefined) return null
  const stayType = (await req.payload
    .findByID({
      collection: STAY_TYPES_SLUG,
      depth: 0,
      id: stayTypeId,
      overrideAccess: true,
      req,
      select: { nightValue: true, pricing: true },
    })
    .catch(() => null)) as null | {
    nightValue?: null | number
    pricing?: null | { unit?: null | PricingUnit }
  }
  return getStayValue(stayType?.nightValue, stayType?.pricing?.unit, {
    guestCount: stay.guestCount ?? 1,
    nights: countNights(
      stay.startTime,
      stay.endTime ?? stay.startTime,
      await getEventTimezone(req.payload, stay, req),
    ),
  })
}
