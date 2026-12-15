import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { STAY_ROOMS_SLUG } from '../slugs'
import type { Reservation } from '../types'

/**
 * Sets a stay's `location` to its room's, so whoever may read the stay sees
 * where it is without reading the room, which only staff may. Whatever a
 * request sends is replaced, on create and whenever the room changes, and a
 * stay without one gets it on its next write.
 */
export const setStayLocation: CollectionBeforeChangeHook<Reservation> = async ({
  context,
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const room = getId(data.resource ?? originalDoc?.resource)
  const unchanged =
    operation === 'update' &&
    room === getId(originalDoc?.resource) &&
    getId(originalDoc?.location) !== undefined
  // A room that moved sets its stays' location itself (`syncStayLocations`).
  if (unchanged && !context?.skipReservationHooks) {
    return { ...data, location: getId(originalDoc?.location) }
  }
  if (room === undefined) return { ...data, location: null }
  const found = (await req.payload.findByID({
    collection: STAY_ROOMS_SLUG,
    id: room,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
    select: { location: true },
  })) as { location?: unknown } | null
  return { ...data, location: getId(found?.location) ?? null }
}
