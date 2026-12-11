import { APIError, type CollectionBeforeDeleteHook } from 'payload'

/**
 * Refuses a user's deletion of a booking that has a payment entry, so the
 * payment keeps its record: it is cancelled instead, and refunded where money
 * is owed back. A request with no user (the Local API) may still delete one.
 */
export const refuseDeletingPaidBooking: CollectionBeforeDeleteHook = async ({
  collection,
  id,
  req,
}) => {
  if (!req.user) return
  const booking = (await req.payload.findByID({
    collection: collection.slug as 'registrations',
    depth: 0,
    id,
    overrideAccess: true,
    req,
    select: { payment: { entries: true } },
  })) as { payment?: null | { entries?: null | unknown[] } }
  if ((booking.payment?.entries?.length ?? 0) > 0) {
    // server-string: staff deleting a booking in the admin, worded by req.t
    throw new APIError(
      req.t('reservation:bookings.deleteRefused' as never),
      409,
    )
  }
}
