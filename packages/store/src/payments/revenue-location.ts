import type { Payload, PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'

import { getStoreOptions } from '../options'
import { LOCATIONS_SLUG } from '../slugs'

/**
 * Returns the slug of the location an order's revenue belongs to, for the
 * Stripe payment's `location` metadata: the location where the order is
 * collected, else the main location, which ships. Undefined in an app without
 * locations or when the location cannot be read: a missing label never stops
 * a payment.
 */
export const resolveRevenueLocation = async (
  payload: Payload,
  pickupLocation: unknown,
  req?: PayloadRequest,
): Promise<string | undefined> => {
  if (!getStoreOptions(payload).places) return undefined
  if (
    pickupLocation &&
    typeof pickupLocation === 'object' &&
    'slug' in pickupLocation &&
    typeof pickupLocation.slug === 'string'
  ) {
    return pickupLocation.slug
  }
  const id = getId(pickupLocation)
  const location = await payload
    .findOne({
      collection: LOCATIONS_SLUG,
      depth: 0,
      overrideAccess: true,
      req,
      select: { slug: true },
      where:
        id === undefined ? { main: { equals: true } } : { id: { equals: id } },
    })
    .catch(() => null)
  return (location as null | { slug?: null | string })?.slug ?? undefined
}
