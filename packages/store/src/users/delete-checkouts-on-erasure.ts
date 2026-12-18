import type { CollectionBeforeChangeHook } from 'payload'

import { TRANSACTIONS_SLUG } from '../slugs'

/**
 * Deletes, when an account is erased (the profile plugin's `erasedAt` is
 * first set), the person's checkouts that never became an order and were
 * not paid, in the same write: each holds the buyer's name, contact and
 * addresses. The task for abandoned checkouts deletes the same rows after
 * `retention.abandonedCheckoutDays`, which may be `false`.
 */
export const deleteCheckoutsOnErasure: CollectionBeforeChangeHook<{
  erasedAt?: null | string
  id: number | string
}> = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc) return data
  if (!data.erasedAt || originalDoc.erasedAt) return data
  const { docs } = await req.payload.delete({
    collection: TRANSACTIONS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { customer: { equals: originalDoc.id } },
        { order: { exists: false } },
        { status: { in: ['pending', 'failed', 'cancelled', 'expired'] } },
      ],
    },
  })
  // For the erasure's journal entry, which names only what was done.
  if (docs.length > 0) {
    ;((req.context.erasedAlso ??= []) as string[]).push(
      'unfinished checkouts deleted',
    )
  }
  return data
}
