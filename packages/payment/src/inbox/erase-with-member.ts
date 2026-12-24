import type {
  CollectionAfterChangeHook,
  CollectionAfterOperationHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  PayloadRequest,
} from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { PAYER_PAIRINGS_SLUG } from '../slugs'
import {
  isStripeConfigured,
  getStripeClient,
  isStripeResourceMissing,
} from '../stripe/client'

/**
 * The `req.context` key under which a hook before the write leaves the
 * Stripe customer that the hook after it deletes, by collection and account
 * id. Stripe cannot undo a deleted customer, and deleting one cancels its
 * subscriptions, so the call waits until every hook that may still refuse
 * the write has run.
 */
const CUSTOMERS_TO_DELETE = 'paymentCustomersToDelete'

type Account = { id: number | string; stripeCustomerId?: null | string }

const getDocumentKey = (slug: string, id: number | string) =>
  `${slug}:${String(id)}`

/**
 * Notes the account's customer for deletion after the write, or drops an
 * older note when it has none, so a note a refused write left behind is
 * never acted on. Every hook that acts on a note follows one of these in the
 * same operation. Returns whether a customer was noted.
 */
const noteCustomer = (
  req: PayloadRequest,
  slug: string,
  account: Account,
): boolean => {
  const key = getDocumentKey(slug, account.id)
  const customer = account.stripeCustomerId
  if (customer && isStripeConfigured(req.payload)) {
    ;((req.context[CUSTOMERS_TO_DELETE] ??= {}) as Record<string, string>)[
      key
    ] = customer
    return true
  }
  const notes = req.context[CUSTOMERS_TO_DELETE] as
    | Record<string, string>
    | undefined
  if (notes) delete notes[key]
  return false
}

/**
 * Deletes the customer noted for the account, if any. A customer Stripe no
 * longer has counts as deleted; any other failure throws, which undoes the
 * write it follows. Returns whether a customer was deleted.
 */
const deleteNotedCustomer = async (
  req: PayloadRequest,
  slug: string,
  id: number | string,
): Promise<boolean> => {
  const notes = req.context[CUSTOMERS_TO_DELETE] as
    | Record<string, string>
    | undefined
  const key = getDocumentKey(slug, id)
  const customer = notes?.[key]
  if (!notes || !customer) return false
  delete notes[key]
  try {
    await getStripeClient(req.payload).customers.del(customer)
  } catch (error) {
    if (!isStripeResourceMissing(error)) throw error
  }
  return true
}

/**
 * Deletes the pairings of a bank-printed name with the account. They are
 * documents in the app's database, so a refused write takes their delete
 * back with it. Returns what was done, for an erasure's journal entry.
 */
const deletePairings = async (
  req: PayloadRequest,
  member: Account,
): Promise<string[]> => {
  const { docs } = throwOnBulkErrors(
    await req.payload.delete({
      collection: PAYER_PAIRINGS_SLUG,
      overrideAccess: true,
      req,
      where: { member: { equals: member.id } },
    }),
  )
  return docs.length > 0 ? ['the payments inbox’s payer pairings deleted'] : []
}

/**
 * Returns whether this write is an account's erasure (the profile plugin's
 * `erasedAt` set).
 */
const isErasure = (
  operation: string,
  data: { erasedAt?: null | string } | undefined,
  previous: { erasedAt?: null | string } | undefined,
): boolean =>
  operation === 'update' &&
  Boolean(previous) &&
  Boolean(data?.erasedAt) &&
  !previous?.erasedAt

/**
 * Deletes, in the same write as an account's erasure, the pairings of the
 * person's name and the account's customer id; the customer Stripe keeps
 * for them is deleted after the write (`deleteCustomerOfErased`). A failure
 * throws, and the erasure's write fails with it.
 */
export const erasePayerRecords: CollectionBeforeChangeHook<{
  erasedAt?: null | string
  id: number | string
  stripeCustomerId?: null | string
}> = async ({ collection, data, operation, originalDoc, req }) => {
  if (!originalDoc || !isErasure(operation, data, originalDoc)) return data
  const done = await deletePairings(req, originalDoc)
  if (noteCustomer(req, collection.slug, originalDoc)) {
    data.stripeCustomerId = null
  }
  // For the erasure's journal entry, which names only what was done.
  ;((req.context.erasedAlso ??= []) as string[]).push(...done)
  return data
}

/**
 * Deletes the customer Stripe keeps for the person after an erasure's
 * write, once every hook that could refuse the erasure has run.
 */
export const deleteCustomerOfErased: CollectionAfterChangeHook<{
  erasedAt?: null | string
  id: number | string
}> = async ({ collection, data, doc, operation, previousDoc, req }) => {
  if (!isErasure(operation, data, previousDoc)) return doc
  if (await deleteNotedCustomer(req, collection.slug, previousDoc.id)) {
    ;((req.context.erasedAlso ??= []) as string[]).push(
      'the Stripe customer deleted',
    )
  }
  return doc
}

/**
 * Deletes the pairings of the person's name with an account deleted
 * outright, as an erasure does, and notes its Stripe customer for
 * `deleteCustomersWithMembers`. The customer id is read here with full
 * access, since the deleted document a hook after it receives shows
 * only what the caller may read.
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
  })) as Account | null
  if (!member) return
  await deletePairings(req, member)
  noteCustomer(req, collection.slug, member)
}

/**
 * Deletes the customer Stripe keeps for each person once their accounts are
 * deleted. A plugin listed later may refuse a delete in its own
 * `beforeDelete` (a running monthly donation, a stay under way), and a delete
 * of several accounts with one refused is rolled back
 * (`assertNoDeleteRefused`, which runs first); by now every check has passed.
 */
export const deleteCustomersWithMembers: CollectionAfterOperationHook = async (
  args,
) => {
  const { collection, operation, req, result } = args
  if (operation !== 'delete' && operation !== 'deleteByID') return result
  const deleted = (operation === 'delete' ? result.docs : [result]) as Account[]
  for (const { id } of deleted) {
    await deleteNotedCustomer(req, collection.slug, id)
  }
  return result
}
