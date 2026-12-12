import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import { readJsonBody } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import { startMerge } from '../../account/merge-flow'
import type { User } from '../../types'

// server-strings: staff — staff start a merge from the admin panel

/**
 * The `POST /api/users/:id/merge-requests` endpoint, with which staff start
 * a merge from the surviving account's document, naming the duplicate by
 * email. It creates a `user-merge-requests` row and emails a confirmation
 * link to both accounts; `executeMergeEndpoint` runs the merge once both
 * sides confirm.
 *
 * Its answer says when no account has the address, unlike the self-service
 * endpoints: the caller is staff, who can search the users collection.
 */
export const requestMergeEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/merge-requests',
  handler: async (req) => {
    const { payload, routeParams, user } = req
    const survivorId = routeParams?.id as string | undefined

    if (!user || !hasAnyPermission(req, 'mergeUsers', 'manageUserRecords')) {
      return Response.json(
        { message: 'Only staff may start a merge.' },
        { status: 403 },
      )
    }

    if (!survivorId) {
      return Response.json({ message: 'Missing user id.' }, { status: 400 })
    }

    const body = await readJsonBody<{ loserEmail?: unknown; note?: unknown }>(
      req,
    )

    const loserEmail =
      typeof body.loserEmail === 'string' ? normalizeEmail(body.loserEmail) : ''
    const note = typeof body.note === 'string' ? body.note : undefined

    if (!loserEmail) {
      return Response.json(
        { message: 'Enter the duplicate account’s email address.' },
        { status: 400 },
      )
    }

    let survivor: User
    try {
      survivor = (await payload.findByID({
        id: String(survivorId),
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        req,
      })) as User
    } catch {
      return Response.json({ message: 'Account not found.' }, { status: 404 })
    }

    if (survivor.email.toLowerCase() === loserEmail) {
      return Response.json(
        { message: 'That is this account’s own email address.' },
        { status: 400 },
      )
    }

    const loser = (await payload.findOne({
      collection: 'users',
      where: { email: { equals: loserEmail } },
      depth: 0,
      overrideAccess: true,
      req,
    })) as User | null

    if (!loser) {
      return Response.json(
        { message: 'No account found with that email address.' },
        { status: 404 },
      )
    }

    const started = await startMerge({ loser, note, req, survivor })
    if ('existingMergeRequestId' in started) {
      return Response.json(
        {
          existingMergeRequestId: started.existingMergeRequestId,
          message:
            'One of these accounts already has a merge request in progress.',
        },
        { status: 409 },
      )
    }

    return Response.json({
      failedSides:
        started.failedSides.length > 0 ? started.failedSides : undefined,
      mergeRequestId: started.mergeRequestId,
      ok: true,
    })
  },
}
