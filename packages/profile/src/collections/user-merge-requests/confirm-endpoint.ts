import { APIError, type Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  hashToken,
  lockRow,
  readJsonBody,
  createRefusalError,
  withTransaction,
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
      createRefusalError(
        400,
        'profile.refusals.linkInvalid',
        'That link is no longer valid.',
      )

    if (!id) throw invalid()

    const body = await readJsonBody<{ token?: unknown }>(req)

    const token = typeof body.token === 'string' ? body.token : ''
    if (!token) throw invalid()

    // The row is taken first, so a confirmation of the other side made at
    // the same moment is read here once it has committed, never written over.
    const confirmed = await withTransaction(req, async () => {
      // A link naming no request is invalid; any other failure is the
      // server's. Every refusal below comes before the request's update, so
      // the rollback a throw brings undoes only the lock's touch.
      try {
        await lockRow(req, {
          collection: 'user-merge-requests',
          id: String(id),
        })
      } catch (error) {
        throw error instanceof APIError && error.status === 404
          ? invalid()
          : error
      }
      const mergeRequest = (await payload.findByID({
        id: String(id),
        collection: 'user-merge-requests',
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
        req,
      })) as null | UserMergeRequest
      if (!mergeRequest) throw invalid()

      if (
        mergeRequest.status !== 'pending' &&
        mergeRequest.status !== 'confirmed'
      ) {
        // Completed, cancelled, or expired: nothing left to confirm.
        throw invalid()
      }

      // A side's link ran out before it confirmed; the daily purge marks the
      // request expired.
      if (isMergeRequestDead(mergeRequest)) throw invalid()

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

      if (!survivorTokenValid && !loserTokenValid) throw invalid()

      const side: 'loser' | 'survivor' = survivorTokenValid
        ? 'survivor'
        : 'loser'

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

      return { bothConfirmed, mergeRequest, side }
    })
    const { bothConfirmed, mergeRequest, side } = confirmed

    // A merge the member started runs once both have confirmed; a failed
    // run leaves the request `confirmed`, for staff to run again.
    const memberStarted = Boolean(
      (mergeRequest as { memberStarted?: boolean | null }).memberStarted,
    )
    const survivorId = getId(mergeRequest.survivor)
    const loserId = getId(mergeRequest.loser)
    if (memberStarted && bothConfirmed && survivorId && loserId) {
      try {
        await completeMerge({
          loserId,
          memberStarted,
          mergeRequestId: mergeRequest.id,
          req,
          survivorId,
        })
        // answer: which side confirmed and that the merge ran, naming no account
        return Response.json({ bothConfirmed, merged: true, ok: true, side })
      } catch (error) {
        payload.logger.error(
          { err: error, loserId, survivorId },
          'confirm-merge: the member-started merge failed, nothing kept',
        )
      }
    }

    // answer: which side confirmed and whether both have, naming no account
    return Response.json({ bothConfirmed, ok: true, side })
  },
}
