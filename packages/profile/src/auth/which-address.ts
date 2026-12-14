import type { BetterAuthPlugin } from 'better-auth'
import { createAuthEndpoint } from 'better-auth/api'
import * as z from 'zod'

import type { BasePayload } from 'payload'

import { hashToken, refusalResponse } from '@pravahaone/shared/payload'

import { findEmailOwner, normalizeEmail } from '../account/user-emails'
import { emailLocaleFor } from '../email/context'
import { signInPath } from '../lib/auth-view-paths'
import { afterAnswer, sendAuthMessage } from './auth-mail'
import { tellHeldAddress } from './closed-account-notice'

/** How long an address that was written to is left alone. */
const ONE_A_DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the key-value store's key for the last answer to an address: its
 * hash, so the store holds no address and erasure can find it.
 */
export const whichAddressKey = (address: string): string =>
  `profile:which-address:${hashToken(normalizeEmail(address))}`

/** Mails the address what a sign-in with it would tell, at most once a day. */
const answerAddress = async (payload: BasePayload, address: string) => {
  const found = await findEmailOwner({ address, payload })
  const owner = found?.owner
  if (
    !owner ||
    !found.row.isPrimary ||
    owner.deletedAt ||
    owner.erasedAt ||
    owner.memorializedAt
  ) {
    await tellHeldAddress(payload, address)
    return
  }
  const waitKey = whichAddressKey(address)
  const last = await payload.kv.get<{ at: number }>(waitKey)
  if (last && Date.now() - last.at < ONE_A_DAY_MS) return
  await payload.kv.set(waitKey, { at: Date.now() })
  const locale = emailLocaleFor(payload, { preferred: owner.preferredLocale })
  await sendAuthMessage(payload, {
    email: address,
    kind: 'accountHere',
    locale,
    url: `${payload.config.serverURL}${signInPath(locale)}`,
  })
}

/**
 * The `POST /which-address` endpoint of Better Auth (`/api/auth/which-address`
 * in the app), with no session: a person who forgot which address they used
 * enters one, `{ email }`. The answer is the same whatever the address; only
 * its inbox learns anything. An account's sign-in address is told it has an
 * account here; an added or closed account's address gets the mail a
 * sign-in with it would send. At most one mail a day to an address.
 *
 * A Better Auth route so that the app's captcha and the per-caller
 * `rateLimit` hold it as they hold the sign-in routes that mail.
 */
export const whichAddressPlugin = (
  getPayload: () => BasePayload,
): BetterAuthPlugin => ({
  id: 'pravaha-which-address',
  endpoints: {
    whichAddress: createAuthEndpoint(
      '/which-address',
      {
        body: z.object({ email: z.unknown() }).partial(),
        method: 'POST',
      },
      async (ctx) => {
        const payload = getPayload()
        const { email } = ctx.body
        const address = typeof email === 'string' ? normalizeEmail(email) : ''
        if (!address.includes('@')) {
          return refusalResponse(
            400,
            'profile.refusals.fields.invalidEmail',
            'That does not look like an email address.',
          )
        }

        // Everything that depends on the address happens after the answer,
        // where the app sends mail after the response, so the answer takes
        // the same time whatever the address.
        await afterAnswer(payload, async () => {
          try {
            await answerAddress(payload, address)
          } catch (error) {
            // Logged, never surfaced: the answer is the same for every
            // address.
            payload.logger.error({
              err: error,
              msg: 'which-address: failed to answer an address',
            })
          }
        })
        return Response.json({ ok: true })
      },
    ),
  },
})
