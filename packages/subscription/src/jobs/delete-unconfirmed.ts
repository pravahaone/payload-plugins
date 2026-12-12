import type { TaskConfig } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { SUBSCRIBERS_SLUG } from '../slugs'
import type { Subscriber } from '../types'

const DELETE_UNCONFIRMED_TASK = 'subscriptionDeleteUnconfirmed'

/** How long a subscriber nobody confirmed is kept after its link expired. */
const KEPT_AFTER_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000

/** How many subscribers one read takes. */
const PAGE = 1000

/**
 * The `subscriptionDeleteUnconfirmed` task, which deletes each subscriber
 * whose every subscription is still `pending` a week after the confirmation
 * link expired. Anyone can type an address into the form, and with no
 * confirmation there is no consent to keep it for. Runs once a day.
 */
export const deleteUnconfirmedTask: TaskConfig<{
  input: Record<string, never>
  output: { deleted: number }
}> = {
  slug: DELETE_UNCONFIRMED_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'deleted', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 40 4 * * *', queue: 'default' }],
  handler: async ({ req }) => {
    const { payload } = req
    const expired = new Date(Date.now() - KEPT_AFTER_EXPIRY_MS).toISOString()
    let deleted = 0
    // Every page, by id: a page can hold nobody to delete, so a run that
    // read one page would stop at the same subscribers each day.
    let after: null | number | string = null
    for (;;) {
      const { docs } = await payload.find({
        collection: SUBSCRIBERS_SLUG,
        depth: 0,
        limit: PAGE,
        overrideAccess: true,
        pagination: false,
        req,
        select: { subscriptions: true },
        sort: 'id',
        where: {
          and: [
            { confirmationExpiresAt: { less_than: expired } },
            { 'subscriptions.status': { equals: 'pending' } },
            ...(after === null ? [] : [{ id: { greater_than: after } }]),
          ],
        },
      })
      const rows = docs as Pick<Subscriber, 'id' | 'subscriptions'>[]
      if (rows.length === 0) break
      after = rows[rows.length - 1]!.id
      // The query finds a pending subscription; each subscriber is then
      // checked for any that is not pending.
      const ids = rows
        .filter(({ subscriptions }) =>
          (subscriptions ?? []).every((row) => row.status === 'pending'),
        )
        .map(({ id }) => id)
      if (ids.length === 0) continue
      const result = await payload.delete({
        collection: SUBSCRIBERS_SLUG,
        overrideAccess: true,
        req,
        where: { id: { in: ids } },
      })
      throwOnBulkErrors(result)
      deleted += result.docs.length
    }
    return { output: { deleted } }
  },
}
