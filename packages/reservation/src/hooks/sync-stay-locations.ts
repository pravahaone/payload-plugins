import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { RESERVATIONS_SLUG } from '../slugs'
import type { StayRoom } from '../types'

/**
 * Moves every stay of a room, past ones included, to the room's new location,
 * so the house's check-in desk, which lists a stay by its own `location`, and
 * the collection's access, which reads the room's, agree on where it is.
 */
export const syncStayLocations: CollectionAfterChangeHook<StayRoom> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const location = getId(doc.location)
  if (operation !== 'update' || location === getId(previousDoc?.location))
    return doc
  await req.payload.update({
    collection: RESERVATIONS_SLUG,
    // The stays' own checks are for a guest's change, not a room's move.
    context: { skipReservationHooks: true },
    data: { location } as never,
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
    where: { resource: { equals: doc.id } },
  })
  return doc
}
