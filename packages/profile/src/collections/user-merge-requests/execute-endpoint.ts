import type { Endpoint } from 'payload'

import { readJsonBody, withTransaction } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import { MergeAbortedError, mergeUsers } from '../../account/merge-users'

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
      return Response.json(
        { message: 'Only staff may execute a merge.' },
        { status: 403 },
      )
    }

    if (!id) {
      return Response.json(
        { message: 'Missing merge request id.' },
        { status: 400 },
      )
    }

    const body = await readJsonBody<{
      confirmLoserEmail?: unknown
      confirmSurvivorEmail?: unknown
    }>(req)

    const confirmSurvivorEmail =
      typeof body.confirmSurvivorEmail === 'string'
        ? body.confirmSurvivorEmail.trim().toLowerCase()
        : ''
    const confirmLoserEmail =
      typeof body.confirmLoserEmail === 'string'
        ? body.confirmLoserEmail.trim().toLowerCase()
        : ''

    if (!confirmSurvivorEmail || !confirmLoserEmail) {
      return Response.json(
        {
          message:
            'Both accounts’ current email addresses must be entered to confirm this merge.',
        },
        { status: 400 },
      )
    }

    let mergeRequest
    try {
      mergeRequest = await payload.findByID({
        id: String(id),
        collection: 'user-merge-requests',
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch {
      return Response.json(
        { message: 'Merge request not found.' },
        { status: 404 },
      )
    }

    if (mergeRequest.status !== 'confirmed') {
      return Response.json(
        {
          message:
            'Both accounts must confirm the merge by email before it can be executed.',
        },
        { status: 400 },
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
      return Response.json(
        { message: 'This merge request is missing one of its accounts.' },
        { status: 400 },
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
      return Response.json(
        {
          message:
            'Those addresses do not match the accounts’ current email addresses.',
        },
        { status: 400 },
      )
    }

    try {
      const result = await withTransaction(req, async () => {
        const merged = await mergeUsers({ loserId, payload, req, survivorId })
        await payload.update({
          id: mergeRequest.id,
          collection: 'user-merge-requests',
          data: { completedAt: new Date().toISOString(), status: 'completed' },
          depth: 0,
          overrideAccess: true,
          req,
        })
        return merged
      })

      const summaryLines = [
        `Merged with ${result.loserEmail} (staff-initiated, both addresses confirmed by email).`,
        result.repointed.length > 0
          ? `Repointed: ${result.repointed.join('; ')}.`
          : 'Nothing else to repoint - the loser account had no other records.',
        result.discarded.length > 0
          ? `Discarded: ${result.discarded.join('; ')}.`
          : undefined,
        result.fieldDifferences.length > 0
          ? `The loser's values where the survivor kept its own (copy one across by hand if it should stand): ${result.fieldDifferences
              .map(
                (diff) =>
                  `${diff.field} (loser: ${JSON.stringify(diff.loser)})`,
              )
              .join(', ')}.`
          : undefined,
      ].filter((line): line is string => Boolean(line))

      try {
        await payload.create({
          collection: 'user-journal',
          data: {
            detail: summaryLines.join('\n\n'),
            event: 'other',
            user: survivorId,
          },
          depth: 0,
          overrideAccess: true,
          req,
        })
      } catch (error) {
        payload.logger.error(
          { err: error, survivorId },
          'execute-merge: failed writing the journal entry',
        )
      }

      // answer: the merge's summary for staff: ids, the loser's email, what moved, and the loser's values where the survivor kept its own
      return Response.json({ ...result, ok: true })
    } catch (error) {
      if (error instanceof MergeAbortedError) {
        payload.logger.error(
          { err: error, loserId, survivorId },
          'execute-merge: aborted, nothing kept',
        )

        return Response.json({ message: error.message }, { status: 500 })
      }

      payload.logger.error(
        { err: error, loserId, survivorId },
        'execute-merge: unexpected failure',
      )

      return Response.json(
        { message: 'The merge failed unexpectedly. Try again.' },
        { status: 500 },
      )
    }
  },
}
