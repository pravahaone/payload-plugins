import { APIError, type Endpoint } from 'payload'

import { readJsonBody, throwOnBulkErrors } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'

// server-strings: staff — an admin memorializes an account from the admin panel

/**
 * The `POST /api/users/:id/memorialize` endpoint, which marks the account of
 * someone who has died. `memorializedAt` blocks sign-in, the open sessions
 * are deleted, and the journal records it; another plugin can act on
 * `memorializedAt` from a `beforeChange` hook. Whoever handles the person's
 * affairs uses their own account and a `handles-affairs` relationship. On
 * an account already memorialized, a call creates the journal entry if it
 * is missing and deletes the open sessions.
 */
export const memorializeEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/memorialize',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    if (!hasAnyPermission(req, 'memorializeUsers')) {
      throw new APIError('Only an admin may memorialize an account.', 403)
    }

    if (!id) throw new APIError('Missing user id.', 400)

    const body = await readJsonBody<{ note?: unknown }>(req)

    // Null only where there is no such account; a database fault throws.
    const user = await payload.findByID({
      collection: 'users',
      id: String(id),
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
    if (!user) throw new APIError('User not found.', 404)

    const already = Boolean(user.memorializedAt)
    const note =
      typeof body.note === 'string' ? body.note.slice(0, 2000) : undefined

    if (!already) {
      await payload.update({
        collection: 'users',
        id: String(id),
        data: {
          memorializedAt: new Date().toISOString(),
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    }

    const journaled =
      already &&
      (
        await payload.count({
          collection: 'user-journal',
          overrideAccess: true,
          req,
          where: {
            and: [
              { user: { equals: user.id } },
              { event: { equals: 'memorialized' } },
            ],
          },
        })
      ).totalDocs > 0
    if (!journaled) {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail:
            note ??
            'Memorialized. Sign-in blocked, mailings suppressed, history retained.',
          event: 'memorialized',
          // A relationship takes the numeric id, not the route's string.
          user: user.id,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    }

    // The sign-in block stops only new sessions, so the open ones go.
    try {
      throwOnBulkErrors(
        await payload.delete({
          collection: 'sessions',
          where: { user: { equals: String(id) } },
          overrideAccess: true,
          req,
        }),
      )
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'Memorialize: failed clearing sessions',
        userId: id,
      })
    }

    if (already) return Response.json({ ok: true, alreadyMemorialized: true })

    payload.logger.info({ msg: 'Account memorialized', userId: id })

    return Response.json({ ok: true })
  },
}
