import type { Endpoint } from 'payload'

import { readJsonBody, refuse, requireUser } from '@pravahaone/shared/payload'

import { afterAnswerWith } from '../../account/after-answer'
import { startMerge } from '../../account/merge-flow'
import { withData } from '../../account/refusals'
import { stepUp } from '../../account/step-up'
import { findEmailOwner, normalizeEmail } from '../../account/user-emails'
import type { User } from '../../types'

/** How soon an account may ask again, as a link to add an address. */
const ASK_COOLDOWN_MS = 60 * 1000

/**
 * The `POST /api/users/request-own-merge` endpoint, with which a signed-in
 * member says they have another account here and gives one of its addresses, `{
 * email }`. A merge starts with the member's account as the one that stays, and
 * the member's address is mailed its confirmation link. Where a live account
 * holds the address, that account is mailed its own link, and once both
 * confirm, the merge runs. Otherwise the request names no other account and
 * ends when its links expire (`startMerge`). A new ask replaces the member's
 * earlier request that has not completed. The answer and the member's mail are
 * the same whoever holds the address, and the answer comes first: the work is
 * done after it, where the app sends email after the response. Asking takes a
 * recent sign-in.
 */
export const requestOwnMergeEndpoint: Endpoint = {
  method: 'post',
  path: '/request-own-merge',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<{ email?: unknown }>(req)
    const address =
      typeof body.email === 'string' ? normalizeEmail(body.email) : ''
    if (!address.includes('@')) {
      throw refuse(
        400,
        'profile.refusals.fields.invalidEmail',
        'That does not look like an email address.',
      )
    }

    await stepUp(req)

    const waitKey = `profile:own-merge:${user.id}`
    const last = await payload.kv.get<{ at: number }>(waitKey)
    const sinceLast = last ? Date.now() - last.at : Infinity
    if (sinceLast < ASK_COOLDOWN_MS) {
      throw withData(
        refuse(
          429,
          'profile.refusals.linkSentRecently',
          'A link was sent a moment ago. Wait a minute before asking for another.',
        ),
        { retryAfterMs: ASK_COOLDOWN_MS - sinceLast },
      )
    }

    const owner = (await findEmailOwner({ address, payload, req }))?.owner
    // A fact about the member's own account, so saying it reveals nothing.
    if (owner && String(owner.id) === String(user.id)) {
      throw refuse(
        400,
        'profile.refusals.emailAlreadyYours',
        'That address is already on your account.',
      )
    }
    await payload.kv.set(waitKey, { at: Date.now() })

    // Everything that depends on the address happens after the answer.
    await afterAnswerWith(
      req,
      async (later) => {
        const loser =
          owner && !owner.deletedAt && !owner.erasedAt && !owner.memorializedAt
            ? owner
            : null
        try {
          await startMerge({
            askedAddress: address,
            loser,
            memberStarted: true,
            req: later,
            survivor: (await payload.findByID({
              collection: 'users',
              depth: 0,
              id: user.id,
              overrideAccess: true,
              req: later,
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
      },
      'request-own-merge: failed to start the merge',
    )
    return Response.json({ ok: true })
  },
}
