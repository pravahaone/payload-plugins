import type { Endpoint } from 'payload'

import { idOf } from '@pravahaone/shared'
import { readJsonBody, signInRequired } from '@pravahaone/shared/payload'

import { relatedPeopleOf } from '../../account/related-people'
import { isMemberRelationshipType } from '../../lib/relationship-types'
import type { User } from '../../types'

/**
 * The `GET /api/users/related-people` endpoint, which answers the people
 * related to the signed-in member, in the member's types, without the staff
 * note; a closed account among them is marked, so it can still be ended. The
 * `relationships` field itself stays staff's to read.
 */
export const relatedPeopleEndpoint: Endpoint = {
  method: 'get',
  path: '/related-people',
  handler: async (req) => {
    if (!req.user) return signInRequired('profile.refusals.signInRequired')
    // answer: the member's related people: account id, name and type
    return Response.json({
      people: await relatedPeopleOf(req.payload, req.user.id, req, {
        closed: true,
      }),
    })
  },
}

/**
 * `POST /api/users/end-relationship`: the signed-in member ends one of their
 * relationships, `{ relatedUser, type }`. `mirrorRelationshipInverse`
 * removes the other person's row and journals both. A row that is not
 * there, or not of a member's type, is answered as done.
 */
export const endRelationshipEndpoint: Endpoint = {
  method: 'post',
  path: '/end-relationship',
  handler: async (req) => {
    const { payload, user } = req
    if (!user) return signInRequired('profile.refusals.signInRequired')

    const body = await readJsonBody<{ relatedUser?: unknown; type?: unknown }>(
      req,
    )
    const relatedUser =
      typeof body.relatedUser === 'string' ||
      typeof body.relatedUser === 'number'
        ? String(body.relatedUser)
        : ''
    if (!relatedUser || !isMemberRelationshipType(body.type)) {
      // server-string: a request no page sends
      return Response.json(
        { message: 'Missing relationship.' },
        { status: 400 },
      )
    }

    const own = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: user.id,
      overrideAccess: true,
      req,
    })) as User
    const rows = own.relationships ?? []
    const kept = rows.filter(
      (row) =>
        !(
          row.type === body.type &&
          String(idOf(row.relatedUser)) === relatedUser
        ),
    )
    if (kept.length !== rows.length) {
      await payload.update({
        collection: 'users',
        data: { relationships: kept },
        depth: 0,
        id: user.id,
        overrideAccess: true,
        req,
      })
    }
    return Response.json({ ok: true })
  },
}
