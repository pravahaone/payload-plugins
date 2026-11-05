import type { PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'

import { nightsBetween, stayValue, type PricingUnit } from '../lib/pricing'
import { STAY_TYPES_SLUG } from '../slugs'
import type { Reservation } from '../types'

/**
 * A stay's good-faith value, for the receipt of a gift paid with it: its
 * stay type's value of a night over its nights and party (`stayValue`).
 * `null` where the stay type gives no value or cannot be read.
 */
export const valueOfStay = async (
  req: PayloadRequest,
  stay: Pick<Reservation, 'endTime' | 'guestCount' | 'service' | 'startTime'>,
): Promise<null | number> => {
  const stayTypeId = idOf(stay.service)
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
  return stayValue(stayType?.nightValue, stayType?.pricing?.unit, {
    guestCount: stay.guestCount ?? 1,
    nights: nightsBetween(stay.startTime, stay.endTime ?? stay.startTime),
  })
}
