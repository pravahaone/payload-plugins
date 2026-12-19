import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  hashToken,
  lockRow,
  readJsonBody,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import { getClaimOwner } from '../../account/email-claim'
import { completeMerge } from '../../account/merge-flow'
import { isMergeRequestDead } from '../../account/merge-requests'
import type { User, UserMergeRequest } from '../../types'

/**
 * Marks the sign-in address of the account that stays as confirmed. Its link
 * was mailed to that address, so whoever holds the link has shown the
 * mailbox is theirs, as a verification link shows it. Nothing is marked
 * once the account signs in with another address than the one mailed, or
 * while another account holds the address as a confirmed one.
 */
const confirmMailedAddress = async (
  req: PayloadRequest,
  mergeRequest: UserMergeRequest,
) => {
  const survivorId = getId(mergeRequest.survivor)
  if (!survivorId) return
  const survivor = (await req.payload.findByID({
    id: survivorId,
    collection: 'users',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
    select: { email: true, emailVerified: true },
  })) as null | Pick<User, 'email' | 'emailVerified'>
  if (!survivor || survivor.emailVerified) return
  if (survivor.email !== mergeRequest.survivorEmailSnapshot) return
  // The index on `emails.address` would refuse the mark, and the link with
  // it.
  const holder = await getClaimOwner(survivor.email, req.payload)
  if (holder !== undefined && holder !== String(survivorId)) return
  await req.payload.update({
    id: survivorId,
    collection: 'users',
    data: { emailVerified: true },
    depth: 0,
    overrideAccess: true,
    req,
  })
}

/**
 * The `POST /api/user-merge-requests/:id/confirm` endpoint, which redeems one
 * side's confirmation link, emailed to each account. It sets that side's
 * `survivorConfirmedAt` or `loserConfirmedAt` and, once both are set,
 * `status: 'confirmed'`. The link of the account that stays also confirms
 * that account's sign-in address. A merge the member started then runs
 * here, since they asked while signed in; one staff started waits for
 * `executeMergeEndpoint`, so staff review it before it runs.
 *
 * No session is required: holding the token is the proof, and the other
 * account's owner may not be signed in on this device. It is a POST, never
 * a GET, so an email scanner fetching the link cannot confirm a merge; the
 * page at `/auth/merge/confirm` asks for a click first.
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

      if (side === 'survivor') await confirmMailedAddress(req, mergeRequest)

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
