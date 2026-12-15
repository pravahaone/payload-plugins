import type { PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  getConfirmationExpiry,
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
 * merged here. Where the survivor has a live request, or the loser has one
 * and staff asked, nothing starts and its id is returned; a dead one is
 * marked `expired` first. When a member asks, a live request they started
 * for their own account is `cancelled` instead, with both links, and the
 * new one takes its place.
 *
 * Where `loser` is `null`, or a member asked and the loser has a live
 * request, the row names no loser and holds no loser token, and only the
 * survivor is mailed. Its survivor link confirms as any other; the loser
 * side cannot, so the request ends when its links expire or a new ask
 * replaces it, and the daily purge then deletes it.
 */
export const startMerge = async ({
  askedAddress,
  loser: givenLoser,
  memberStarted = false,
  note,
  req,
  survivor,
}: {
  /** The other account's address as given; the survivor's mail names it. */
  askedAddress: string
  loser: null | User
  memberStarted?: boolean
  note?: string
  req: PayloadRequest
  survivor: User
}): Promise<
  | { existingMergeRequestId: number | string }
  | { failedSides: ('loser' | 'survivor')[]; mergeRequestId: number | string }
> => {
  const { payload } = req

  /** Returns the account's live request, after marking a dead one expired. */
  const getLiveRequest = async (id: number | string) => {
    const existingRequest = (await payload.findOne({
      collection: 'user-merge-requests',
      where: {
        and: [
          { status: { in: ['pending', 'confirmed'] } },
          {
            or: [{ survivor: { equals: id } }, { loser: { equals: id } }],
          },
        ],
      },
      depth: 0,
      overrideAccess: true,
      req,
    })) as UserMergeRequest | null
    // A `pending` request whose unconfirmed side's link has run out can
    // never reach `confirmed`. The daily purge marks it expired; a new
    // request between the same accounts does not wait for it.
    if (!existingRequest || !isMergeRequestDead(existingRequest)) {
      return existingRequest
    }
    await payload.update({
      id: existingRequest.id,
      collection: 'user-merge-requests',
      data: { status: 'expired' },
      depth: 0,
      overrideAccess: true,
      req,
    })
    return null
  }

  const survivorRequest = await getLiveRequest(survivor.id)
  if (survivorRequest) {
    const isOwnAsk =
      memberStarted &&
      survivorRequest.memberStarted &&
      String(getId(survivorRequest.survivor)) === String(survivor.id)
    if (!isOwnAsk) return { existingMergeRequestId: survivorRequest.id }
    await payload.update({
      id: survivorRequest.id,
      collection: 'user-merge-requests',
      data: {
        cancelledAt: new Date().toISOString(),
        loserTokenHash: null,
        status: 'cancelled',
        survivorTokenHash: null,
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
  const loserRequest = givenLoser ? await getLiveRequest(givenLoser.id) : null
  if (loserRequest && !memberStarted) {
    return { existingMergeRequestId: loserRequest.id }
  }
  // The member is mailed as for an address with no account.
  const loser = loserRequest ? null : givenLoser

  const survivorToken = createToken()
  const loserToken = loser ? createToken() : null
  const tokenExpiresAt = getConfirmationExpiry()

  const mergeRequest = await payload.create({
    collection: 'user-merge-requests',
    data: {
      loser: loser?.id,
      loserEmailSnapshot: loser?.email ?? askedAddress,
      loserTokenHash: loserToken ? hashToken(loserToken) : undefined,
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

  const sides: {
    otherEmail: string
    side: 'loser' | 'survivor'
    to: string
    token: string
  }[] = [
    {
      otherEmail: askedAddress,
      side: 'survivor',
      to: survivor.email,
      token: survivorToken,
    },
  ]
  if (loser && loserToken) {
    sides.push({
      otherEmail: survivor.email,
      side: 'loser',
      to: loser.email,
      token: loserToken,
    })
  }
  const emailResults = await Promise.allSettled(
    sides.map(({ otherEmail, side, to, token }) =>
      sendMergeConfirmationEmail({
        memberStarted,
        mergeRequestId: mergeRequest.id,
        otherEmail,
        payload,
        side,
        to,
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

  const startedBy = memberStarted ? 'started by the member' : 'staff-initiated'
  const summaryLines = [
    `Merged with ${result.loserEmail} (${startedBy}, both addresses confirmed by email).`,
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
