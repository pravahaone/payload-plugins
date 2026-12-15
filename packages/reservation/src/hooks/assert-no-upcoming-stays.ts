import { APIError, type CollectionBeforeDeleteHook } from 'payload'

import { getBlockingStatuses } from '../server/blocking-statuses'
import { RESERVATIONS_SLUG } from '../slugs'

/**
 * Refuses to delete an account of the app's users collection while a stay of
 * its holds a room for nights still to come, which would leave the room held by
 * nobody the house could reach. The refusal says how many; staff cancel them
 * first.
 */
export const assertNoUpcomingStays: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { totalDocs } = await req.payload.count({
    collection: RESERVATIONS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { customer: { equals: id } },
        { status: { in: getBlockingStatuses(req.payload) } },
        { endTime: { greater_than: new Date().toISOString() } },
      ],
    },
  })
  if (totalDocs > 0) {
    // server-string: staff deleting an account in the admin, worded by req.t
    throw new APIError(
      req.t(
        'reservation:stays.accountDeleteRefused' as never,
        { count: totalDocs } as never,
      ),
      409,
    )
  }
}
