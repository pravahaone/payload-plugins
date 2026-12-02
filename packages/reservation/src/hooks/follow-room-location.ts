import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { RESERVATIONS_SLUG } from '../slugs'
import type { StayRoom } from '../types'

/**
 * On the rooms: a room moved to another location takes its stays with it,
 * so the house desk, which lists a stay by the location it carries, and
 * the collection's access, which reads the room's, agree on where it is.
 * Every stay of the room, past ones included, since a stay is where its
 * room is.
 */
export const followRoomLocation: CollectionAfterChangeHook<StayRoom> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  const location = idOf(doc.location)
  if (operation !== 'update' || location === idOf(previousDoc?.location))
    return doc
  await req.payload.update({
    collection: RESERVATIONS_SLUG,
    // The stays' own checks are for a guest's change; this is the room's.
    context: { skipReservationHooks: true },
    data: { location } as never,
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
    where: { resource: { equals: doc.id } },
  })
  return doc
}
