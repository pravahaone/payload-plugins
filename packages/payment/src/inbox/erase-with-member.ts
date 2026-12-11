import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  PayloadRequest,
} from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { PAYER_PAIRINGS_SLUG } from '../slugs'
import { stripeConfigured, stripeOf } from '../stripe/client'
import { stripeResourceMissing } from '../stripe/paid-with'

/**
 * Deletes what this plugin keeps of a person that is not a record: the
 * pairings of a bank-printed name with the account, and the customer Stripe
 * keeps for them, whose payments Stripe keeps as its own records. A customer
 * Stripe no longer has counts as deleted. Returns what was done, for an
 * erasure's journal entry.
 */
const deletePayerRecords = async (
  req: PayloadRequest,
  member: { id: number | string; stripeCustomerId?: null | string },
): Promise<string[]> => {
  const done: string[] = []
  const { docs } = throwOnBulkErrors(
    await req.payload.delete({
      collection: PAYER_PAIRINGS_SLUG,
      overrideAccess: true,
      req,
      where: { member: { equals: member.id } },
    }),
  )
  if (docs.length > 0) done.push('the payments inbox’s payer pairings deleted')
  const customer = member.stripeCustomerId
  if (customer && stripeConfigured(req.payload)) {
    try {
      await stripeOf(req.payload).customers.del(customer)
    } catch (error) {
      if (!stripeResourceMissing(error)) throw error
    }
    done.push('the Stripe customer deleted')
  }
  return done
}

/**
 * An account's erasure (profile's `erasedAt` set) deletes, in the same
 * write, the person's payer records (`deletePayerRecords`). A failure
 * aborts the erasure's scrub, which is run again.
 */
export const erasePayerRecords: CollectionBeforeChangeHook<{
  erasedAt?: null | string
  id: number | string
  stripeCustomerId?: null | string
}> = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc) return data
  if (!data.erasedAt || originalDoc.erasedAt) return data
  const done = await deletePayerRecords(req, originalDoc)
  if (done.includes('the Stripe customer deleted')) data.stripeCustomerId = null
  // For the erasure's journal entry, which names only what was done.
  ;((req.context.erasedAlso ??= []) as string[]).push(...done)
  return data
}

/**
 * An account deleted outright, as an app without the profile plugin removes
 * one, takes the person's payer records with it, as an erasure does.
 */
export const deletePayerRecordsWithMember: CollectionBeforeDeleteHook = async ({
  collection,
  id,
  req,
}) => {
  const member = (await req.payload.findByID({
    collection: collection.slug,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
  })) as null | { id: number | string; stripeCustomerId?: null | string }
  if (member) await deletePayerRecords(req, member)
}
