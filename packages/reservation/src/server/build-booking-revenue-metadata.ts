import type { Payload, PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'

import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_ROOMS_SLUG,
} from '../slugs'

/**
 * Builds the metadata a booking's payment carries at the processor for the
 * accounts: its kind, `event` or `stay`, and the slug of the location whose
 * revenue it is (the event's for a registration, the room's for a stay), so the
 * payments can be split by kind and location. The location is left out when it
 * cannot be found; the metadata never stops a payment.
 */
export const buildBookingRevenueMetadata = async ({
  booking,
  collection,
  payload,
  req,
}: {
  booking: { event?: unknown; resource?: unknown }
  collection: string
  payload: Payload
  req?: PayloadRequest
}): Promise<Record<string, string>> => {
  const parent =
    collection === REGISTRATIONS_SLUG
      ? { collection: EVENTS_SLUG, id: getId(booking.event) }
      : { collection: STAY_ROOMS_SLUG, id: getId(booking.resource) }
  const held =
    collection === REGISTRATIONS_SLUG ? booking.event : booking.resource
  const parentDoc =
    held && typeof held === 'object' && 'location' in held
      ? (held as { location?: unknown })
      : parent.id
        ? ((await payload
            .findByID({
              collection: parent.collection,
              depth: 0,
              id: parent.id,
              overrideAccess: true,
              ...(req ? { req } : {}),
            })
            .catch(() => null)) as { location?: unknown } | null)
        : null
  const location = await getLocationSlug(payload, parentDoc?.location, req)
  return {
    paymentType: collection === REGISTRATIONS_SLUG ? 'event' : 'stay',
    ...(location ? { location } : {}),
  }
}

/**
 * Returns a location's slug, read when the booking holds only its id; none when
 * it cannot be found.
 */
const getLocationSlug = async (
  payload: Payload,
  location: unknown,
  req?: PayloadRequest,
): Promise<string | undefined> => {
  if (location && typeof location === 'object' && 'slug' in location) {
    return typeof location.slug === 'string' ? location.slug : undefined
  }
  const id = getId(location)
  if (id === undefined) return undefined
  const locationRow = (await payload
    .findByID({
      collection: LOCATIONS_SLUG,
      depth: 0,
      id,
      overrideAccess: true,
      select: { slug: true },
      ...(req ? { req } : {}),
    })
    .catch(() => null)) as null | { slug?: null | string }
  return locationRow?.slug ?? undefined
}
