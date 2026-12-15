import { APIError, type CollectionBeforeDeleteHook } from 'payload'

import { REGISTRATIONS_SLUG } from '../slugs'

/**
 * Refuses to delete an event that has registrations, saying how many and that
 * cancelling the event cancels them and tells each guest, instead of the
 * database's own error.
 */
export const assertNoRegistrations: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { totalDocs } = await req.payload.count({
    collection: REGISTRATIONS_SLUG,
    overrideAccess: true,
    req,
    where: { event: { equals: id } },
  })
  if (totalDocs > 0) {
    // server-string: staff deleting an event in the admin, worded by req.t
    throw new APIError(
      req.t(
        'reservation:events.deleteRefused' as never,
        { count: totalDocs } as never,
      ),
      409,
    )
  }
}
