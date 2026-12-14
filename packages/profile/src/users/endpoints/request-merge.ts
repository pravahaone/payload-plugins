import { APIError, type Endpoint } from 'payload'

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
      throw new APIError('Only staff may start a merge.', 403)
    }

    if (!survivorId) throw new APIError('Missing user id.', 400)

    const body = await readJsonBody<{ loserEmail?: unknown; note?: unknown }>(
      req,
    )

    const loserEmail =
      typeof body.loserEmail === 'string' ? normalizeEmail(body.loserEmail) : ''
    const note = typeof body.note === 'string' ? body.note : undefined

    if (!loserEmail) {
      throw new APIError('Enter the duplicate account’s email address.', 400)
    }

    // Null only where there is no such account; a database fault throws.
    const survivor = (await payload.findByID({
      id: String(survivorId),
      collection: 'users',
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })) as null | User
    if (!survivor) throw new APIError('Account not found.', 404)

    if (survivor.email.toLowerCase() === loserEmail) {
      throw new APIError('That is this account’s own email address.', 400)
    }

    const loser = (await payload.findOne({
      collection: 'users',
      where: { email: { equals: loserEmail } },
      depth: 0,
      overrideAccess: true,
      req,
    })) as User | null

    if (!loser) {
      throw new APIError('No account found with that email address.', 404)
    }

    const started = await startMerge({
      askedAddress: loser.email,
      loser,
      note,
      req,
      survivor,
    })
    if ('existingMergeRequestId' in started) {
      throw new APIError(
        'One of these accounts already has a merge request in progress.',
        409,
        { existingMergeRequestId: started.existingMergeRequestId },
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
