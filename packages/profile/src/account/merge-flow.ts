import type { PayloadRequest } from 'payload'

import {
  confirmationExpiry,
  createToken,
  hashToken,
  withTransaction,
} from '@pravahaone/shared/payload'

import type { User, UserMergeRequest } from '../types'
import {
  isMergeRequestDead,
  sendMergeConfirmationEmail,
} from './merge-requests'
import { mergeUsers } from './merge-users'

/**
 * Starts a merge of `loser` into `survivor`: a `user-merge-requests` row
 * and a confirmation link mailed to each account's own address. Nothing is
 * merged here. Where either account already has a live request, nothing
 * starts and its id is returned; a dead one is marked `expired` first.
 */
export const startMerge = async ({
  loser,
  memberStarted = false,
  note,
  req,
  survivor,
}: {
  loser: User
  memberStarted?: boolean
  note?: string
  req: PayloadRequest
  survivor: User
}): Promise<
  | { existingMergeRequestId: number | string }
  | { failedSides: ('loser' | 'survivor')[]; mergeRequestId: number | string }
> => {
  const { payload } = req
  const existingRequest = (await payload.findOne({
    collection: 'user-merge-requests',
    where: {
      and: [
        { status: { in: ['pending', 'confirmed'] } },
        {
          or: [
            { survivor: { equals: survivor.id } },
            { survivor: { equals: loser.id } },
            { loser: { equals: survivor.id } },
            { loser: { equals: loser.id } },
          ],
        },
      ],
    },
    depth: 0,
    overrideAccess: true,
    req,
  })) as UserMergeRequest | null

  if (existingRequest) {
    // Self-healing expiry, not a refusal. A `pending` request whose
    // unconfirmed side's token has died can never reach `confirmed`, and
    // nothing sweeps this collection on a schedule, so without this check
    // a merge between the same two accounts would stay blocked forever by
    // a link nobody can click. Mark it `expired` and start a fresh one.
    if (!isMergeRequestDead(existingRequest)) {
      return { existingMergeRequestId: existingRequest.id }
    }
    await payload.update({
      id: existingRequest.id,
      collection: 'user-merge-requests',
      data: { status: 'expired' },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }

  const survivorToken = createToken()
  const loserToken = createToken()
  const tokenExpiresAt = confirmationExpiry()

  const mergeRequest = await payload.create({
    collection: 'user-merge-requests',
    data: {
      loser: loser.id,
      loserEmailSnapshot: loser.email,
      loserTokenHash: hashToken(loserToken),
      loserTokenExpiresAt: tokenExpiresAt,
      memberStarted,
      note,
      status: 'pending',
      survivor: survivor.id,
      survivorEmailSnapshot: survivor.email,
      survivorTokenHash: hashToken(survivorToken),
      survivorTokenExpiresAt: tokenExpiresAt,
    } as never,
    overrideAccess: true,
    req,
  })

  const sides = [
    { other: loser, self: survivor, side: 'survivor', token: survivorToken },
    { other: survivor, self: loser, side: 'loser', token: loserToken },
  ] as const
  const emailResults = await Promise.allSettled(
    sides.map(({ other, self, side, token }) =>
      sendMergeConfirmationEmail({
        memberStarted,
        mergeRequestId: mergeRequest.id,
        otherEmail: other.email,
        payload,
        side,
        to: self.email,
        token,
      }),
    ),
  )
  const failedSides = sides
    .filter((_, index) => emailResults[index]!.status === 'rejected')
    .map(({ side }) => side)

  if (failedSides.length > 0) {
    payload.logger.error(
      { failedSides, mergeRequestId: mergeRequest.id },
      'request-merge: one or more confirmation emails failed to send',
    )
  }
  return { failedSides, mergeRequestId: mergeRequest.id }
}

/**
 * Runs a confirmed merge and marks its request `completed`, in one
 * transaction, then journals what moved on the survivor. A failure there
 * does not undo the merge. Throws `MergeAbortedError` where the merge
 * stopped, having kept nothing.
 */
export const completeMerge = async ({
  loserId,
  memberStarted,
  mergeRequestId,
  req,
  survivorId,
}: {
  loserId: number | string
  memberStarted: boolean
  mergeRequestId: number | string
  req: PayloadRequest
  survivorId: number | string
}) => {
  const { payload } = req
  const result = await withTransaction(req, async () => {
    const merged = await mergeUsers({
      loserId: String(loserId),
      payload,
      req,
      survivorId: String(survivorId),
    })
    await payload.update({
      id: mergeRequestId,
      collection: 'user-merge-requests',
      data: { completedAt: new Date().toISOString(), status: 'completed' },
      depth: 0,
      overrideAccess: true,
      req,
    })
    return merged
  })

  const summaryLines = [
    `Merged with ${result.loserEmail} (${memberStarted ? 'started by the member' : 'staff-initiated'}, both addresses confirmed by email).`,
    result.repointed.length > 0
      ? `Repointed: ${result.repointed.join('; ')}.`
      : 'Nothing else to repoint - the loser account had no other records.',
    result.discarded.length > 0
      ? `Discarded: ${result.discarded.join('; ')}.`
      : undefined,
    result.fieldDifferences.length > 0
      ? `The loser's values where the survivor kept its own (copy one across by hand if it should stand): ${result.fieldDifferences
          .map((diff) => `${diff.field} (loser: ${JSON.stringify(diff.loser)})`)
          .join(', ')}.`
      : undefined,
  ].filter((line): line is string => Boolean(line))

  try {
    await payload.create({
      collection: 'user-journal',
      data: {
        detail: summaryLines.join('\n\n'),
        event: 'other',
        user: String(survivorId),
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
  } catch (error) {
    payload.logger.error(
      { err: error, survivorId },
      'complete-merge: failed writing the journal entry',
    )
  }
  return result
}
