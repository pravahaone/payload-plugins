import type { Endpoint } from 'payload'

import { readJsonBody, createRefusalError } from '@pravahaone/shared/payload'

import {
  getLiveAddEmailLink,
  getMaskedRequester,
} from '../../account/email-add-link'

/**
 * The `POST /api/users/preview-add-email` endpoint, which answers what the link
 * `requestAddEmailEndpoint` emails would do, for its page to show before anyone
 * confirms. It reads and changes nothing. The token is the authorization, as
 * for `confirmAddEmailEndpoint`, and a token that is not live gets that
 * endpoint's refusal, which says nothing about any account.
 */
export const previewAddEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/preview-add-email',
  handler: async (req) => {
    const body = await readJsonBody<{ token?: unknown }>(req)

    const link =
      typeof body.token === 'string' && body.token
        ? await getLiveAddEmailLink(req, body.token)
        : undefined

    if (!link) {
      throw createRefusalError(
        400,
        'profile.refusals.linkInvalid',
        'That link is no longer valid.',
      )
    }

    return Response.json({
      email: link.pending.address,
      ok: true,
      requester: getMaskedRequester(link.owner),
    })
  },
}
