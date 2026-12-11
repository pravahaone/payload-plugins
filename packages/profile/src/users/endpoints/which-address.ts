import type { Endpoint } from 'payload'

import {
  hashToken,
  readJsonBody,
  refusalResponse,
} from '@pravahaone/shared/payload'

import { findEmailOwner, normalizeEmail } from '../../account/user-emails'
import { afterAnswer, sendAuthMessage } from '../../auth/auth-mail'
import { tellHeldAddress } from '../../auth/closed-account-notice'
import { emailLocaleFor } from '../../email/context'
import { signInPath } from '../../lib/auth-view-paths'

/** How long an address that was written to is left alone. */
const ONE_A_DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the key-value store's key for the last answer to an address: its
 * hash, so the store holds no address and erasure can find it.
 */
export const whichAddressKey = (address: string): string =>
  `profile:which-address:${hashToken(normalizeEmail(address))}`

/**
 * `POST /api/users/which-address`, with no session: a person who forgot
 * which address they used enters one, `{ email }`. The answer is the same
 * whatever the address; only its inbox learns anything. An account's
 * sign-in address is told it has an account here; an added or closed
 * account's address gets the mail a sign-in with it would send. At most one
 * mail a day to an address, so the form cannot fill an inbox.
 */
export const whichAddressEndpoint: Endpoint = {
  method: 'post',
  path: '/which-address',
  handler: async (req) => {
    const { payload } = req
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

    // Everything that depends on the address happens after the answer,
    // where the site sends mail after the response, so the answer takes
    // the same time whatever the address.
    await afterAnswer(payload, async () => {
      try {
        const found = await findEmailOwner({ address, payload })
        const owner = found?.owner
        if (
          owner &&
          found.row.isPrimary &&
          !owner.deletedAt &&
          !owner.erasedAt &&
          !owner.memorializedAt
        ) {
          const waitKey = whichAddressKey(address)
          const last = await payload.kv.get<{ at: number }>(waitKey)
          if (!last || Date.now() - last.at >= ONE_A_DAY_MS) {
            await payload.kv.set(waitKey, { at: Date.now() })
            const locale = emailLocaleFor(payload, {
              preferred: owner.preferredLocale,
            })
            await sendAuthMessage(payload, {
              email: address,
              kind: 'accountHere',
              locale,
              url: `${payload.config.serverURL}${signInPath(locale)}`,
            })
          }
        } else {
          await tellHeldAddress(payload, address)
        }
      } catch (error) {
        // Logged, never surfaced: the answer is the same for every address.
        payload.logger.error({
          err: error,
          msg: 'which-address: failed to answer an address',
        })
      }
    })
    return Response.json({ ok: true })
  },
}
