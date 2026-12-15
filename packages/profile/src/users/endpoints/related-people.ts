import { APIError, type Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  readJsonBody,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import { getAccountRelatedPeople } from '../../account/get-related-people'
import { lockAccounts } from '../../account/lock-accounts'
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
    const user = requireUser(req, 'profile.refusals.signInRequired')
    // answer: the member's related people: account id, name and type
    return Response.json({
      people: await getAccountRelatedPeople(req.payload, user.id, req, {
        closed: true,
      }),
    })
  },
}

/**
 * The `POST /api/users/end-relationship` endpoint, with which the signed-in
 * member ends one of their relationships, `{ relatedUser, type }`.
 * `syncInverseRelationships` removes the other person's row and journals both.
 * A row that is not there, or not of a member's type, is answered as done. Both
 * people's rows are taken before the member's list is read again, so two ends
 * at once, from one side or from both, each land.
 */
export const endRelationshipEndpoint: Endpoint = {
  method: 'post',
  path: '/end-relationship',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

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
      throw new APIError('Missing relationship.', 400)
    }

    const getRelationships = async () =>
      (
        (await payload.findByID({
          collection: 'users',
          depth: 0,
          id: user.id,
          overrideAccess: true,
          req,
        })) as User
      ).relationships ?? []
    const ending = (row: NonNullable<User['relationships']>[number]) =>
      row.type === body.type && String(getId(row.relatedUser)) === relatedUser

    // Only an edge that is there names an account to take.
    if (!(await getRelationships()).some(ending)) {
      return Response.json({ ok: true })
    }
    try {
      await withTransaction(req, async () => {
        await lockAccounts(req, [user.id, relatedUser])
        const rows = await getRelationships()
        const kept = rows.filter((row) => !ending(row))
        if (kept.length === rows.length) return
        await payload.update({
          collection: 'users',
          data: { relationships: kept },
          depth: 0,
          id: user.id,
          overrideAccess: true,
          req,
        })
      })
    } catch (error) {
      // The other account was deleted meanwhile, and its deletion took the
      // edge off this one.
      if (!(error instanceof APIError && error.status === 404)) throw error
    }
    return Response.json({ ok: true })
  },
}
