import type { Endpoint } from 'payload'

import { readJsonBody, throwOnBulkErrors } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'

// server-strings: staff — an admin memorializes an account from the admin panel

/**
 * The `POST /api/users/:id/memorialize` endpoint, which marks the account of
 * someone who has died. `memorializedAt` blocks sign-in, the open sessions
 * are deleted, and the journal records it; another plugin can act on
 * `memorializedAt` from a `beforeChange` hook. Whoever handles the person's
 * affairs uses their own account and a `handles-affairs` relationship.
 */
export const memorializeEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/memorialize',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    if (!hasAnyPermission(req, 'memorializeUsers')) {
      return Response.json(
        { error: 'Only an admin may memorialize an account.' },
        { status: 403 },
      )
    }

    if (!id)
      return Response.json({ error: 'Missing user id.' }, { status: 400 })

    const body = await readJsonBody<{ note?: unknown }>(req)

    let user

    try {
      user = await payload.findByID({
        collection: 'users',
        id: String(id),
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch {
      return Response.json({ error: 'User not found.' }, { status: 404 })
    }

    if (user.memorializedAt) {
      return Response.json({ ok: true, alreadyMemorialized: true })
    }

    const now = new Date().toISOString()
    const note =
      typeof body.note === 'string' ? body.note.slice(0, 2000) : undefined

    await payload.update({
      collection: 'users',
      id: String(id),
      data: {
        memorializedAt: now,
      },
      depth: 0,
      overrideAccess: true,
      req,
    })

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

    payload.logger.info({ msg: 'Account memorialized', userId: id })

    return Response.json({ ok: true })
  },
}
