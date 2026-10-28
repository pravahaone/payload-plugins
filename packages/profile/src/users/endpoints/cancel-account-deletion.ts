import type { Endpoint } from 'payload'

import { signInRequired } from '@pravahaone/shared/payload'

import { clearAccountDeletionRequest } from '../../account/account-deletion'

/**
 * The `POST /api/users/cancel-account-deletion` endpoint, which withdraws the
 * caller's own request to close their account before it is confirmed. It
 * writes no journal entry: nothing has happened to the account yet but a
 * token set and an email sent.
 */
export const cancelAccountDeletionEndpoint: Endpoint = {
  method: 'post',
  path: '/cancel-account-deletion',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    await clearAccountDeletionRequest({ payload, req, userId: user.id })

    return Response.json({ ok: true })
  },
}
