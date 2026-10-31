import type { CollectionBeforeDeleteHook } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { PAYMENT_REPORTS_SLUG } from '../slugs'

/**
 * Deletes a member's payment reports with their account, as a `beforeDelete`
 * hook on the app's auth collection. A report names its member by a
 * required relationship, which the database cannot empty, so the delete
 * would fail otherwise; the money a report was settled by stays on the
 * record it paid and in the payments inbox. Passing `req` keeps these in
 * the delete's transaction.
 */
export const deleteMemberReports: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  throwOnBulkErrors(
    await req.payload.delete({
      collection: PAYMENT_REPORTS_SLUG,
      overrideAccess: true,
      req,
      where: { member: { equals: id } },
    }),
  )
}
