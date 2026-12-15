import type { PayloadRequest, TaskConfig } from 'payload'

import { getId } from '@pravahaone/shared'

import { getStoreOptions } from '../options'
import { CARTS_SLUG, TRANSACTIONS_SLUG } from '../slugs'

/** The task that deletes the checkouts nobody finished. */
const DELETE_ABANDONED_CHECKOUTS_TASK = 'storeDeleteAbandonedCheckouts'

/**
 * Deletes the payment attempts that never became an order and were not
 * paid, once `retention.abandonedCheckoutDays` have passed since they were
 * last changed (`false` keeps them): a checkout started long ago and opened
 * again today is still open. Each holds the buyer's name, contact and
 * addresses. A cart never ordered and left as long goes too, once no
 * checkout of it is left. Returns how many were deleted.
 */
export const deleteAbandonedCheckouts = async (
  req: PayloadRequest,
  now: number = Date.now(),
): Promise<number> => {
  const days = getStoreOptions(req.payload).retention.abandonedCheckoutDays
  if (days === false) return 0
  const before = new Date(now - days * 86_400_000).toISOString()
  const { docs } = await req.payload.delete({
    collection: TRANSACTIONS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { order: { exists: false } },
        { status: { not_equals: 'succeeded' } },
        {
          updatedAt: { less_than: before },
        },
      ],
    },
  })
  return docs.length + (await deleteAbandonedCarts(req, before))
}

/**
 * Deletes the carts never ordered and unchanged since `before` that no
 * checkout names.
 */
const deleteAbandonedCarts = async (
  req: PayloadRequest,
  before: string,
): Promise<number> => {
  const { docs: carts } = await req.payload.find({
    collection: CARTS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: {},
    where: {
      and: [
        { purchasedAt: { exists: false } },
        { updatedAt: { less_than: before } },
      ],
    },
  })
  if (carts.length === 0) return 0
  const { docs: named } = await req.payload.find({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { cart: true },
    where: { cart: { in: carts.map(({ id }) => id) } },
  })
  const kept = new Set(named.map(({ cart }) => String(getId(cart))))
  const left = carts.filter(({ id }) => !kept.has(String(id)))
  if (left.length === 0) return 0
  const { docs } = await req.payload.delete({
    collection: CARTS_SLUG,
    overrideAccess: true,
    req,
    where: { id: { in: left.map(({ id }) => id) } },
  })
  return docs.length
}

/**
 * The task that runs `deleteAbandonedCheckouts` once a day in the app's job
 * runner, also while the plugin is `disabled`: the buyers' details are still
 * held.
 */
export const deleteAbandonedCheckoutsTask: TaskConfig<{
  input: Record<string, never>
  output: { deleted: number }
}> = {
  slug: DELETE_ABANDONED_CHECKOUTS_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'deleted', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 0 4 * * *', queue: 'default' }],
  handler: async ({ req }) => ({
    output: { deleted: await deleteAbandonedCheckouts(req) },
  }),
}
