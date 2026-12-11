import type { Endpoint } from 'payload'

import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { startMerge } from '../../account/merge-flow'
import { stepUp } from '../../account/step-up'
import { findEmailOwner, normalizeEmail } from '../../account/user-emails'
import type { User } from '../../types'

/** How soon an account may ask again, as a link to add an address. */
const ASK_COOLDOWN_MS = 60 * 1000

/**
 * `POST /api/users/request-own-merge`: a signed-in member says they have
 * another account here and gives one of its addresses, `{ email }`. Where a
 * live account holds it, a merge starts with the member's account as the
 * one that stays, and each account is mailed its own confirmation link;
 * once both confirm, the merge runs. The answer is the same whether or not
 * the address has an account, and whether or not a merge was already under
 * way. Asking takes a recent sign-in.
 */
export const requestOwnMergeEndpoint: Endpoint = {
  method: 'post',
  path: '/request-own-merge',
  handler: async (req) => {
    const { payload, user } = req
    if (!user) return signInRequired('profile.refusals.signInRequired')

    const body = await readJsonBody<{ email?: unknown }>(req)
    const address =
      typeof body.email === 'string' ? normalizeEmail(body.email) : ''
    if (!address.includes('@')) {
      return refusalResponse(
        400,
        'profile.refusals.fields.invalidEmail',
        'That does not look like an email address.',
      )
    }

    const refused = await stepUp(req)
    if (refused) return refused

    const waitKey = `profile:own-merge:${user.id}`
    const last = await payload.kv.get<{ at: number }>(waitKey)
    const sinceLast = last ? Date.now() - last.at : Infinity
    if (sinceLast < ASK_COOLDOWN_MS) {
      return refusalResponse(
        429,
        'profile.refusals.linkSentRecently',
        'A link was sent a moment ago. Wait a minute before asking for another.',
        { extra: { retryAfterMs: ASK_COOLDOWN_MS - sinceLast } },
      )
    }

    const owner = (await findEmailOwner({ address, payload, req }))?.owner
    // A fact about the member's own account, so saying it reveals nothing.
    if (owner && String(owner.id) === String(user.id)) {
      return refusalResponse(
        400,
        'profile.refusals.emailAlreadyYours',
        'That address is already on your account.',
      )
    }
    await payload.kv.set(waitKey, { at: Date.now() })

    if (owner && !owner.deletedAt && !owner.erasedAt && !owner.memorializedAt) {
      try {
        await startMerge({
          loser: owner,
          memberStarted: true,
          req,
          survivor: (await payload.findByID({
            collection: 'users',
            depth: 0,
            id: user.id,
            overrideAccess: true,
            req,
          })) as User,
        })
      } catch (error) {
        // Logged, never surfaced: the answer is the same for every address.
        payload.logger.error({
          err: error,
          msg: 'request-own-merge: failed to start the merge',
          userId: user.id,
        })
      }
    }
    return Response.json({ ok: true })
  },
}
