import { APIError, type Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import { readJsonBody } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import { completeMerge } from '../../account/merge-flow'
import { MergeAbortedError } from '../../account/merge-users'

// server-strings: staff — staff execute a merge from the admin panel

/**
 * The `POST /api/user-merge-requests/:id/execute` endpoint, the only path
 * that runs `mergeUsers`. It refuses unless both accounts have confirmed
 * (`status === 'confirmed'`) and the caller names both accounts' current
 * email addresses: the merge cannot be undone, and the current addresses,
 * not the request's snapshots, are what staff see on screen.
 *
 * Staff only, checked here rather than by the collection's `access`, since
 * the merge runs with `overrideAccess`. The merge and the request's
 * `completed` status are one transaction: on `MergeAbortedError` nothing has
 * changed and `status` stays `'confirmed'`, so calling it again retries.
 * The journal entry is written after; its failure does not undo the merge.
 */
export const executeMergeEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/execute',
  handler: async (req) => {
    const { payload, routeParams, user } = req
    const id = routeParams?.id as string | undefined

    if (!user || !hasAnyPermission(req, 'mergeUsers', 'manageUserRecords')) {
      throw new APIError('Only staff may execute a merge.', 403)
    }

    if (!id) throw new APIError('Missing merge request id.', 400)

    const body = await readJsonBody<{
      confirmLoserEmail?: unknown
      confirmSurvivorEmail?: unknown
    }>(req)

    const confirmSurvivorEmail =
      typeof body.confirmSurvivorEmail === 'string'
        ? normalizeEmail(body.confirmSurvivorEmail)
        : ''
    const confirmLoserEmail =
      typeof body.confirmLoserEmail === 'string'
        ? normalizeEmail(body.confirmLoserEmail)
        : ''

    if (!confirmSurvivorEmail || !confirmLoserEmail) {
      throw new APIError(
        'Both accounts’ current email addresses must be entered to confirm this merge.',
        400,
      )
    }

    // Null only where there is no such request; a database fault throws.
    const mergeRequest = await payload.findByID({
      id: String(id),
      collection: 'user-merge-requests',
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
    if (!mergeRequest) throw new APIError('Merge request not found.', 404)

    if (mergeRequest.status !== 'confirmed') {
      throw new APIError(
        'Both accounts must confirm the merge by email before it can be executed.',
        400,
      )
    }

    const survivorId =
      typeof mergeRequest.survivor === 'object' && mergeRequest.survivor
        ? mergeRequest.survivor.id
        : mergeRequest.survivor
    const loserId =
      typeof mergeRequest.loser === 'object' && mergeRequest.loser
        ? mergeRequest.loser.id
        : mergeRequest.loser

    if (!survivorId || !loserId) {
      throw new APIError(
        'This merge request is missing one of its accounts.',
        400,
      )
    }

    const [survivor, loser] = await Promise.all([
      payload.findByID({
        id: survivorId,
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        req,
      }),
      payload.findByID({
        id: loserId,
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        req,
      }),
    ])

    if (
      survivor.email.toLowerCase() !== confirmSurvivorEmail ||
      loser.email.toLowerCase() !== confirmLoserEmail
    ) {
      throw new APIError(
        'Those addresses do not match the accounts’ current email addresses.',
        400,
      )
    }

    try {
      const result = await completeMerge({
        loserId,
        memberStarted: false,
        mergeRequestId: mergeRequest.id,
        req,
        survivorId,
      })

      // answer: the merge's summary for staff: ids, the loser's email, what moved, and the loser's values where the survivor kept its own
      return Response.json({ ...result, ok: true })
    } catch (error) {
      // The merge's transaction is already rolled back. Both 500s are public:
      // staff read which step failed, or the admin panel's retry sentence,
      // rather than Payload's generic one; the cause is logged here.
      if (error instanceof MergeAbortedError) {
        payload.logger.error(
          { err: error, loserId, survivorId },
          'execute-merge: aborted, nothing kept',
        )

        throw new APIError(error.message, 500, null, true)
      }

      payload.logger.error(
        { err: error, loserId, survivorId },
        'execute-merge: unexpected failure',
      )

      throw new APIError(
        'The merge failed unexpectedly. Try again.',
        500,
        null,
        true,
      )
    }
  },
}
