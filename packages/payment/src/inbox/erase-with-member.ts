import type { CollectionBeforeChangeHook } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { PAYER_PAIRINGS_SLUG } from '../slugs'
import { stripeConfigured, stripeOf } from '../stripe/adapter'

/**
 * An account's erasure (profile's `erasedAt` set) deletes, in the same
 * write, what this plugin keeps of the person that is not a record: the
 * pairings of a bank-printed name with the account, and the customer Stripe
 * keeps for them, whose payments Stripe keeps as its own records. A failure
 * aborts the erasure's scrub, which is run again. A customer Stripe no
 * longer has counts as deleted.
 */
export const erasePayerRecords: CollectionBeforeChangeHook<{
  erasedAt?: null | string
  id: number | string
  stripeCustomerId?: null | string
}> = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc) return data
  if (!data.erasedAt || originalDoc.erasedAt) return data
  const done: string[] = []
  const { docs } = throwOnBulkErrors(
    await req.payload.delete({
      collection: PAYER_PAIRINGS_SLUG,
      overrideAccess: true,
      req,
      where: { member: { equals: originalDoc.id } },
    }),
  )
  if (docs.length > 0) done.push('the payments inbox’s payer pairings deleted')
  const customer = originalDoc.stripeCustomerId
  if (customer && stripeConfigured(req.payload)) {
    try {
      await stripeOf(req.payload).customers.del(customer)
    } catch (error) {
      if ((error as { code?: string }).code !== 'resource_missing') throw error
    }
    data.stripeCustomerId = null
    done.push('the Stripe customer deleted')
  }
  // For the erasure's journal entry, which names only what was done.
  ;((req.context.erasedAlso ??= []) as string[]).push(...done)
  return data
}
