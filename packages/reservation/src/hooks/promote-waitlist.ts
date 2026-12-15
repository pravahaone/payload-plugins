import {
  isolateObjectProperty,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'

import { getId } from '@pravahaone/shared'

import type { RegistrationStatus } from '../lib/registration-status'
import { promoteWaitlistFor, PROMOTION_REASONS } from '../server/promotion'
import { lockEvent } from '../server/registration-placement'
import type { Registration } from '../types'

/**
 * Returns whether a status change is a cancellation. It counts any, since the
 * status a write reads first may be stale and a promotion with nothing open
 * changes nothing.
 */
const isCancellation = (
  from: null | RegistrationStatus | undefined,
  to: null | RegistrationStatus | undefined,
): boolean => to === 'cancelled' && from !== 'cancelled'

/**
 * Locks the event (`lockEvent`) before a cancellation, ahead of the
 * registration as a placement locks them, so the promotion after it counts in
 * turn with every other placement and cancellation for the event.
 */
export const lockEventOnRelease: CollectionBeforeChangeHook<
  Registration
> = async ({ data, operation, originalDoc, req }) => {
  const eventId = getId(originalDoc?.event)
  if (
    operation === 'update' &&
    eventId !== undefined &&
    isCancellation(originalDoc?.status, data?.status)
  ) {
    await lockEvent(req, eventId)
  }
  return data
}

/**
 * Promotes the waitlist after any cancellation, in its transaction; a promotion
 * is never a cancellation, so it cannot recurse. The number promoted is left in
 * `req.context.promotedOnCancellation` for the staff notice after it.
 */
export const promoteWaitlist: CollectionAfterChangeHook<Registration> = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (operation !== 'update') return doc
  if (!isCancellation(previousDoc?.status, doc.status)) return doc

  const promoted = await promoteWaitlistFor({
    eventId: getId(doc.event),
    reason: PROMOTION_REASONS.cancellation,
    req: isolateObjectProperty(req, 'context'),
  })
  // For the staff notice, on `req.context`, which the next hook is handed: a
  // nested read may have replaced it since this hook got its `context`.
  req.context.promotedOnCancellation = promoted
  return doc
}
