import type { Endpoint } from 'payload'

import { idOf } from '@pravahaone/shared'
import {
  hashToken,
  readJsonBody,
  refusalResponse,
} from '@pravahaone/shared/payload'

import { completeMerge } from '../../account/merge-flow'
import { isMergeRequestDead } from '../../account/merge-requests'
import type { UserMergeRequest } from '../../types'

/**
 * The `POST /api/user-merge-requests/:id/confirm` endpoint, which redeems one
 * side's confirmation link, emailed to each account. It sets that side's
 * `survivorConfirmedAt` or `loserConfirmedAt` and, once both are set,
 * `status: 'confirmed'`. A merge the member started then runs here, since
 * they asked while signed in; one staff started waits for
 * `executeMergeEndpoint`, so staff review it before it runs.
 *
 * No session is required: holding the token is the proof, and the other
 * account's owner may not be signed in on this device. It is a POST, never
 * a GET, so an email scanner fetching the link cannot confirm a merge; the
 * page at `/account/merge/confirm` asks for a click first.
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

    // A merge the member started runs once both have confirmed; a failed
    // run leaves the request `confirmed`, for staff to run again.
    const memberStarted = Boolean(
      (mergeRequest as { memberStarted?: boolean | null }).memberStarted,
    )
    const survivorId = idOf(mergeRequest.survivor)
    const loserId = idOf(mergeRequest.loser)
    if (memberStarted && bothConfirmed && survivorId && loserId) {
      try {
        await completeMerge({
          loserId,
          memberStarted,
          mergeRequestId: mergeRequest.id,
          req,
          survivorId,
        })
        return Response.json({ bothConfirmed, merged: true, ok: true, side })
      } catch (error) {
        payload.logger.error(
          { err: error, loserId, survivorId },
          'confirm-merge: the member-started merge failed, nothing kept',
        )
      }
    }

    return Response.json({ bothConfirmed, ok: true, side })
  },
}
