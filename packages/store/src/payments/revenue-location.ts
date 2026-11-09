import type { Payload, PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'

import { storeOptions } from '../options'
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
  if (!storeOptions(payload).places) return undefined
  if (
    pickupLocation &&
    typeof pickupLocation === 'object' &&
    'slug' in pickupLocation &&
    typeof pickupLocation.slug === 'string'
  ) {
    return pickupLocation.slug
  }
  const id = idOf(pickupLocation)
  const { docs } = await payload
    .find({
      collection: LOCATIONS_SLUG,
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      select: { slug: true },
      where:
        id === undefined ? { main: { equals: true } } : { id: { equals: id } },
    })
    .catch(() => ({ docs: [] }))
  return (docs[0] as undefined | { slug?: null | string })?.slug ?? undefined
}
