import type { Endpoint } from 'payload'

import {
  hashToken,
  readJsonBody,
  refusalResponse,
} from '@pravahaone/shared/payload'

import { isMergeRequestDead } from '../../account/merge-requests'
import type { UserMergeRequest } from '../../types'

/**
 * `POST /api/user-merge-requests/:id/confirm` redeems one side of the
 * dual-confirmation link `requestMergeEndpoint` mails to both accounts. See
 * the `user-merge-requests` collection header for the full design.
 *
 * No session required, the same "holding the token is the authorization"
 * shape as `confirmAccountDeletionEndpoint`: the loser-side recipient in
 * particular may not be signed in, or may be on a different device than the
 * one they usually use for that account.
 *
 * POST, not GET, like every other bearer-link endpoint: a mail scanner
 * pre-fetching the link must not be able to confirm a merge by itself. The
 * frontend landing page (`/account/merge/confirm`) requires an explicit
 * click first.
 *
 * Does not merge anything. This only flips one of
 * `survivorConfirmedAt`/`loserConfirmedAt` and, once both are set, the
 * request's `status` to `'confirmed'`. A separate staff action
 * (`executeMergeEndpoint`) still has to run the merge itself. Two gates:
 * both addresses verified within the same flow (this endpoint), and staff
 * review before anything irreversible happens (that one).
 */
export const confirmMergeRequestEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/confirm',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    const invalid = () =>
      refusalResponse(
        400,
        'profile.refusals.linkInvalid',
        'That link is no longer valid.',
      )

    if (!id) return invalid()

    const body = await readJsonBody<{ token?: unknown }>(req)

    const token = typeof body.token === 'string' ? body.token : ''
    if (!token) return invalid()

    let mergeRequest: UserMergeRequest
    try {
      mergeRequest = (await payload.findByID({
        id: String(id),
        collection: 'user-merge-requests',
        depth: 0,
        overrideAccess: true,
        req,
      })) as UserMergeRequest
    } catch {
      return invalid()
    }

    if (
      mergeRequest.status !== 'pending' &&
      mergeRequest.status !== 'confirmed'
    ) {
      // Completed, cancelled, or expired: nothing left to confirm.
      return invalid()
    }

    // Self-healing expiry, same reasoning as `requestMergeEndpoint`'s
    // duplicate check: nothing sweeps this collection on a schedule, so a
    // `pending` row whose not-yet-confirmed side's token is already dead
    // would otherwise sit forever looking "in progress" to staff even though
    // clicking either remaining link can no longer do anything. Whoever
    // clicks a dead link is what flips it.
    if (isMergeRequestDead(mergeRequest)) {
      await payload.update({
        id: mergeRequest.id,
        collection: 'user-merge-requests',
        data: { status: 'expired' },
        depth: 0,
        overrideAccess: true,
        req,
      })
      return invalid()
    }

    const now = Date.now()

    const tokenHash = hashToken(token)

    const survivorTokenValid =
      mergeRequest.survivorTokenHash &&
      tokenHash === mergeRequest.survivorTokenHash &&
      mergeRequest.survivorTokenExpiresAt &&
      new Date(mergeRequest.survivorTokenExpiresAt).getTime() > now

    const loserTokenValid =
      mergeRequest.loserTokenHash &&
      tokenHash === mergeRequest.loserTokenHash &&
      mergeRequest.loserTokenExpiresAt &&
      new Date(mergeRequest.loserTokenExpiresAt).getTime() > now

    if (!survivorTokenValid && !loserTokenValid) return invalid()

    const side: 'loser' | 'survivor' = survivorTokenValid ? 'survivor' : 'loser'

    // Idempotent: clicking an already-confirmed link again reports the
    // current state rather than erroring.
    const alreadyConfirmed =
      side === 'survivor'
        ? Boolean(mergeRequest.survivorConfirmedAt)
        : Boolean(mergeRequest.loserConfirmedAt)

    const survivorConfirmedAt =
      side === 'survivor'
        ? new Date().toISOString()
        : mergeRequest.survivorConfirmedAt
    const loserConfirmedAt =
      side === 'loser'
        ? new Date().toISOString()
        : mergeRequest.loserConfirmedAt

    const bothConfirmed =
      Boolean(survivorConfirmedAt) && Boolean(loserConfirmedAt)

    if (!alreadyConfirmed) {
      await payload.update({
        id: mergeRequest.id,
        collection: 'user-merge-requests',
        data: {
          loserConfirmedAt,
          status: bothConfirmed ? 'confirmed' : 'pending',
          survivorConfirmedAt,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    }

    return Response.json({ bothConfirmed, ok: true, side })
  },
}
