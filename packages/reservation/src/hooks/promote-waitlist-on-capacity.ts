import type { CollectionAfterChangeHook } from 'payload'

import { promoteWaitlistFor, PROMOTION_REASONS } from '../server/promotion'
import type { Event } from '../types'

/**
 * Promotes an event's waitlist on a published save that may have opened seats:
 * a session's capacity raised, a session added, or the event published with
 * either. Every published save runs the promotion, since the previous document
 * a publish sees is the last draft, which already has the new capacity; the
 * promotion changes nothing when nothing fits. Runs in the event's own
 * transaction, where the update has already locked it.
 */
export const promoteWaitlistOnCapacity: CollectionAfterChangeHook<
  Event
> = async ({ context, doc, operation, req }) => {
  if (context?.skipRegistrationHooks || operation !== 'update') return doc
  if (doc._status !== 'published') return doc
  await promoteWaitlistFor({
    eventId: doc.id,
    reason: PROMOTION_REASONS.capacity,
    req,
  })
  return doc
}
