import { APIError, type Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import { readJsonBody, requireUser } from '@pravahaone/shared/payload'

/**
 * The `POST /api/users/cancel-add-email` endpoint, which withdraws one of the
 * caller's pending requests to add an address. A pending row holds no claim,
 * so this is a plain delete with no guard or journal entry.
 */
export const cancelAddEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/cancel-add-email',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<{ address?: unknown }>(req)

    const address =
      typeof body.address === 'string' ? normalizeEmail(body.address) : ''

    if (!address) {
      // server-string: a request no page sends
      throw new APIError('Missing address.', 400)
    }

    const row = await payload.findOne({
      collection: 'pending-email-links',
      where: { address: { equals: address }, owner: { equals: user.id } },
      depth: 0,
      overrideAccess: true,
      req,
    })

    if (!row) {
      // Confirmed, expired or never there: nothing to cancel, so success, not
      // a 404 the page would have to tell from a failure.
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
