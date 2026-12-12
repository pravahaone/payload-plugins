import type { Payload, TaskConfig, Where } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { liftAgeRestrictions } from './age-restrictions'
import { invitationsOf } from './relationship-invitations'
import { updateEmailRows } from './user-emails'

const PURGE_EXPIRED_TASK = 'profileDeleteExpired'

/** A rate-limit row is past every window (the longest is an hour) after a day. */
const RATE_LIMIT_KEPT_MS = 1000 * 60 * 60 * 24

/**
 * Deletes what has expired: Better Auth's sessions, verifications and
 * rate-limit rows, the pending address links and the expired invitations to
 * record a relationship, with the address each was sent to; clears the hash of
 * every expired closure, undo and merge link; marks expired a merge request
 * a side can no longer confirm; and lifts a minor's restriction once they
 * are of age. Better Auth deletes an expired
 * row only when it next reads it. Returns how many rows it touched.
 */
export const purgeExpired = async (payload: Payload): Promise<number> => {
  const now = new Date().toISOString()
  const expired: Where = { expiresAt: { less_than: now } }
  let touched = 0
  const deleted = async (
    collection:
      | 'pending-email-links'
      | 'rateLimits'
      | 'sessions'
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

  // An invitation is a row on its inviter, so each inviter is written.
  const inviting = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    showHiddenFields: true,
    trash: true,
    where: { 'relationshipInvitations.expiresAt': { less_than: now } },
  })
  for (const inviter of inviting.docs) {
    await payload.update({
      collection: 'users',
      data: {
        relationshipInvitations: invitationsOf(inviter).filter(
          (row) => row.expiresAt >= now,
        ),
      } as never,
      depth: 0,
      id: inviter.id,
      overrideAccess: true,
      trash: true,
    })
    touched += 1
  }

  touched += await liftAgeRestrictions(payload)

  return touched
}

/** The scheduled job task that runs `deleteExpired` once a day. */
export const purgeExpiredTask: TaskConfig<{
  input: Record<string, never>
  output: { touched: number }
}> = {
  slug: PURGE_EXPIRED_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'touched', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 40 3 * * *', queue: 'default' }],
  handler: async ({ req }) => ({
    output: { touched: await purgeExpired(req.payload) },
  }),
}
