import {
  createPayloadRequest,
  type Payload,
  type TaskConfig,
  type Where,
} from 'payload'

import { throwOnBulkErrors, withTransaction } from '@pravahaone/shared/payload'

import { liftAgeRestrictions } from './age-restrictions'
import { lockAccounts } from './lock-accounts'
import { getInvitations } from './relationship-invitations'
import { updateEmailRows } from './user-emails'

const DELETE_EXPIRED_TASK = 'profileDeleteExpired'

/**
 * How long an account a provider made is kept while its owner has not
 * accepted the terms.
 */
const UNFINISHED_KEPT_MS = 1000 * 60 * 60 * 24 * 7

/** How long a rate-limit row is kept: past every window (at most an hour). */
const RATE_LIMIT_KEPT_MS = 1000 * 60 * 60 * 24

/**
 * Deletes what has expired: Better Auth's sessions, verifications and
 * rate-limit rows, the pending address links, the accounts a provider made
 * seven days ago whose owners never accepted the terms, and the expired
 * invitations to record a relationship. Clears the hash of every expired
 * closure, undo and merge link; marks expired a merge request a side can no
 * longer confirm, and deletes an expired or cancelled one a member started
 * that names no other account; lifts a minor's restriction once they are of
 * age. Returns how many rows it changed. Better Auth deletes an expired row
 * only when it next reads it.
 */
export const deleteExpired = async (payload: Payload): Promise<number> => {
  const now = new Date().toISOString()
  const expired: Where = { expiresAt: { less_than: now } }
  let touched = 0
  const deleted = async (
    collection:
      | 'pending-email-links'
      | 'rateLimits'
      | 'sessions'
      | 'user-merge-requests'
      | 'users'
      | 'verifications',
    where: Where,
  ) => {
    const result = await payload.delete({
      collection,
      overrideAccess: true,
      where,
    })
    throwOnBulkErrors(result)
    touched += result.docs.length
  }

  await deleted('sessions', expired)
  await deleted('verifications', expired)
  await deleted('rateLimits', {
    lastRequest: { less_than: Date.now() - RATE_LIMIT_KEPT_MS },
  })
  await deleted('pending-email-links', { tokenExpiresAt: { less_than: now } })
  // Through the collection, so its delete hook removes the provider's
  // row and the sessions with the account.
  await deleted('users', {
    and: [
      { joinUnfinished: { equals: true } },
      {
        createdAt: {
          less_than: new Date(Date.now() - UNFINISHED_KEPT_MS).toISOString(),
        },
      },
    ],
  })

  const closures = await payload.update({
    collection: 'users',
    data: { deletionTokenHash: null },
    depth: 0,
    overrideAccess: true,
    trash: true,
    where: {
      and: [
        { deletionTokenHash: { exists: true } },
        { deletionTokenExpiresAt: { less_than: now } },
      ],
    },
  })
  throwOnBulkErrors(closures)
  touched += closures.docs.length

  for (const side of ['loser', 'survivor'] as const) {
    const merges = await payload.update({
      collection: 'user-merge-requests',
      data: { [`${side}TokenHash`]: null },
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { [`${side}TokenHash`]: { exists: true } },
          { [`${side}TokenExpiresAt`]: { less_than: now } },
        ],
      },
    })
    throwOnBulkErrors(merges)
    touched += merges.docs.length
    // A side that did not confirm in time leaves the request expired.
    const dead = await payload.update({
      collection: 'user-merge-requests',
      data: { status: 'expired' },
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { status: { equals: 'pending' } },
          { [`${side}ConfirmedAt`]: { exists: false } },
          { [`${side}TokenExpiresAt`]: { less_than: now } },
        ],
      },
    })
    throwOnBulkErrors(dead)
    touched += dead.docs.length
  }
  // An ended request the member started that names no other account.
  await deleted('user-merge-requests', {
    and: [
      { status: { in: ['cancelled', 'expired'] } },
      { memberStarted: { equals: true } },
      { loser: { exists: false } },
    ],
  })

  // The undo link lives on an address row, so each account is written
  // through the rows' own helper.
  const undone = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    select: {},
    trash: true,
    where: {
      and: [
        { 'emails.revertTokenHash': { exists: true } },
        { 'emails.revertTokenExpiresAt': { less_than: now } },
      ],
    },
  })
  for (const { id } of undone.docs) {
    await updateEmailRows({
      mutate: (rows) =>
        rows.map((row) =>
          row.revertTokenHash &&
          row.revertTokenExpiresAt &&
          row.revertTokenExpiresAt < now
            ? { ...row, revertTokenHash: null }
            : row,
        ),
      payload,
      userId: id,
    })
    touched += 1
  }

  // An invitation is a row on its inviter, so each inviter is written:
  // read again once the row is taken, so one sent meanwhile is kept.
  const inviting = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    trash: true,
    where: { 'relationshipInvitations.expiresAt': { less_than: now } },
  })
  for (const { id } of inviting.docs) {
    const req = await createPayloadRequest({ payload })
    await withTransaction(req, async () => {
      await lockAccounts(req, [id])
      const inviter = await payload.findByID({
        collection: 'users',
        depth: 0,
        id,
        overrideAccess: true,
        req,
        showHiddenFields: true,
        trash: true,
      })
      await payload.update({
        collection: 'users',
        data: {
          relationshipInvitations: getInvitations(inviter).filter(
            (row) => row.expiresAt >= now,
          ),
        } as never,
        depth: 0,
        id,
        overrideAccess: true,
        req,
        trash: true,
      })
    })
    touched += 1
  }

  touched += await liftAgeRestrictions(payload)

  return touched
}

/** The scheduled job task that runs `deleteExpired` once a day. */
export const deleteExpiredTask: TaskConfig<{
  input: Record<string, never>
  output: { touched: number }
}> = {
  slug: DELETE_EXPIRED_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'touched', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 40 3 * * *', queue: 'default' }],
  handler: async ({ req }) => ({
    output: { touched: await deleteExpired(req.payload) },
  }),
}
