import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import { readJsonBody, signInRequired } from '@pravahaone/shared/payload'

/**
 * `POST /api/users/cancel-add-email`: withdraws one of the caller's pending
 * "add an email" requests. A pending row is no claim, so this is a plain
 * delete with no guard or journal entry; `EmailManagementSection` shows it as
 * unverified, and a row nobody could remove after a typo would be worse than
 * none.
 */
export const cancelAddEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/cancel-add-email',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ address?: unknown }>(req)

    const address =
      typeof body.address === 'string' ? normalizeEmail(body.address) : ''

    if (!address) {
      // server-string: a request no page sends
      return Response.json({ message: 'Missing address.' }, { status: 400 })
    }

    const row = await payload.findOne({
      collection: 'pending-email-links',
      where: { address: { equals: address }, owner: { equals: user.id } },
      depth: 0,
      overrideAccess: true,
      req,
    })

    if (!row) {
      // Confirmed, swept or never there: nothing to cancel, so success, not a
      // 404 the page would have to tell from a failure.
      return Response.json({ ok: true })
    }

    await payload.delete({
      collection: 'pending-email-links',
      id: row.id,
      overrideAccess: true,
      req,
    })

    return Response.json({ ok: true })
  },
}
