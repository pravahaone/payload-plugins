import type { Payload, PayloadRequest } from 'payload'

import { getId, normalizeEmail } from '@pravahaone/shared'

import {
  HARD_SUPPRESSION_REASONS,
  type SUPPRESSION_REASONS,
} from '../collections/suppressions'
import { SUBSCRIBERS_SLUG, SUPPRESSIONS_SLUG } from '../slugs'
import type { Subscriber } from '../types'

/**
 * A reason an address is on the do-not-mail list, taken from the collection's
 * options so the two always agree.
 */
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number]['value']

const isHardSuppression = (reason: string): boolean =>
  (HARD_SUPPRESSION_REASONS as readonly string[]).includes(reason)

/**
 * Adds an address to the do-not-mail list, or raises its reason, and never
 * lowers one; returns what it did. The one way code should write a
 * suppression, since it keeps three rules: never downgrade (a `complained`
 * stays one when a later event says `unsubscribed`), do upgrade (an
 * `unsubscribed` becomes `bounced` or `complained`), and stay idempotent when
 * two writes race on the unique `email`, as a retried webhook does.
 *
 * The address is normalized before any lookup or write: two spellings of one
 * address would let a lookup miss a suppression, and mail would be sent.
 */
export const suppressAddress = async ({
  email,
  note,
  payload,
  reason,
  req,
}: {
  email: string
  note?: string
  payload: Payload
  reason: SuppressionReason
  req?: PayloadRequest
}): Promise<'created' | 'unchanged' | 'upgraded'> => {
  const normalized = normalizeEmail(email)

  if (!normalized) return 'unchanged'

  const current = await payload.findOne({
    collection: SUPPRESSIONS_SLUG,
    where: { email: { equals: normalized } },
    depth: 0,
    overrideAccess: true,
    req,
  })

  if (!current) {
    const joined = Boolean(req?.transactionID)
    try {
      await payload.create({
        collection: SUPPRESSIONS_SLUG,
        data: { email: normalized, reason, ...(note ? { note } : {}) },
        depth: 0,
        overrideAccess: true,
        req,
      })

      return 'created'
    } catch (error) {
      // A failed write rolls back the transaction it joined (an erasure's,
      // say), so the caller's write must fail with it.
      if (joined && !req?.transactionID) throw error
      // Most likely the unique index refusing a concurrent insert of the
      // same address, as from a webhook delivered twice: the suppression
      // exists either way. Logged, not thrown, so a real error is still seen.
      payload.logger.warn({
        err: error,
        msg: 'Suppression insert failed; assuming a concurrent write won',
        email: normalized,
      })

      return 'unchanged'
    }
  }

  // Only soft to hard, never the reverse, and never between two hard
  // reasons: the first fact recorded is the one that explains why.
  if (isHardSuppression(current.reason) || !isHardSuppression(reason)) {
    return 'unchanged'
  }

  await payload.update({
    collection: SUPPRESSIONS_SLUG,
    id: current.id,
    data: {
      reason,
      ...(note ? { note } : {}),
    },
    depth: 0,
    overrideAccess: true,
    req,
  })

  return 'upgraded'
}

/**
 * Removes an `unsubscribed` suppression so a new opt-in can be mailed, and
 * returns whether it did; a hard reason is never removed here, only by staff.
 * Called only on confirmation, never on the subscribe request: only proof of
 * mailbox control justifies lifting a do-not-mail instruction, and at request
 * time anyone could lift a stranger's opt-out by typing their address.
 */
export const clearSoftSuppression = async ({
  email,
  payload,
  req,
}: {
  email: string
  payload: Payload
  req?: PayloadRequest
}): Promise<boolean> => {
  const normalized = normalizeEmail(email)

  if (!normalized) return false

  const current = await payload.findOne({
    collection: SUPPRESSIONS_SLUG,
    where: { email: { equals: normalized } },
    depth: 0,
    overrideAccess: true,
    req,
  })

  if (!current || isHardSuppression(current.reason)) return false

  await payload.delete({
    collection: SUPPRESSIONS_SLUG,
    id: current.id,
    overrideAccess: true,
    req,
  })

  return true
}

/**
 * Returns the hard suppression reason of an address, if any: a reason a new
 * opt-in may not override.
 */
export const getHardSuppression = async ({
  email,
  payload,
  req,
}: {
  email: string
  payload: Payload
  req?: PayloadRequest
}): Promise<SuppressionReason | undefined> => {
  const found = await payload.findOne({
    collection: SUPPRESSIONS_SLUG,
    where: { email: { equals: normalizeEmail(email) } },
    depth: 0,
    overrideAccess: true,
    req,
  })

  const reason = found?.reason

  return reason && isHardSuppression(reason) ? reason : undefined
}

/**
 * Marks every subscription of the subscribers at an address, and of those
 * linked to `account`, as unsubscribed. Used for a complaint or a
 * memorialized account, not a bounce: after a bounce the consent stands, so
 * removing the suppression later restores mail without a new opt-in.
 */
export const unsubscribeAllForAddress = async ({
  account,
  email,
  payload,
  req,
}: {
  account?: number | string
  email: string
  payload: Payload
  req?: PayloadRequest
}): Promise<void> => {
  const found = await payload.find({
    collection: SUBSCRIBERS_SLUG,
    where: {
      or: [
        { email: { equals: normalizeEmail(email) } },
        ...(account === undefined ? [] : [{ account: { equals: account } }]),
      ],
    },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })

  const now = new Date().toISOString()

  // Read as the plugin's type: an app with no generated types gets the
  // fallback rather than Payload's untyped document.
  for (const subscriber of found.docs as Subscriber[]) {
    if (!subscriber.subscriptions?.length) continue
    await payload.update({
      collection: SUBSCRIBERS_SLUG,
      id: subscriber.id,
      data: {
        subscriptions: subscriber.subscriptions.map((row) => ({
          ...row,
          tag: getId(row.tag),
          status: 'unsubscribed' as const,
          // Preserved where already set: it records when something
          // happened, not when it was last touched.
          unsubscribedAt: row.unsubscribedAt || now,
        })),
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
}
