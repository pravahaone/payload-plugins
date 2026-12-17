import type { BetterAuthPlugin } from 'better-auth'
import { createAuthEndpoint } from 'better-auth/api'
import * as z from 'zod'

import { createPayloadRequest, type BasePayload, type Payload } from 'payload'

import { createRefusalResponse } from '@pravahaone/shared/payload'

import { takeTurn } from '../account/take-turn'
import { getEmailOwner, normalizeEmail } from '../account/user-emails'
import { resolveEmailLocale } from '../email/email-locale'
import { buildSignInPath } from '../lib/get-auth-view-paths'
import { getSiteOrigin } from '../lib/site-origin'
import { runTaskAfterResponse, sendAuthMessage } from './auth-mail'
import { sendHeldAddressNotice } from './closed-account-notice'
import { getPageLanguage, sendNoAccountNotice } from './no-account-notice'

/** How long an address that was written to is left alone. */
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the key-value store's key for the last answer to an account's
 * sign-in address. It is kept by the account's id, so the store holds
 * nothing of the address and erasure finds it whatever the account held.
 */
export const buildWhichAddressKey = (account: number | string): string =>
  `profile:which-address:${String(account)}`

/** Mails the address what a sign-in with it would tell, at most once a day. */
const answerAddress = async (
  payload: BasePayload,
  address: string,
  pageLanguage: string | undefined,
) => {
  const found = await getEmailOwner({ address, payload })
  const owner = found?.owner
  // The captcha holds this route wherever the app has one, so the request
  // passed it; an app without one sends an unknown address nothing.
  if (!owner) {
    await sendNoAccountNotice(payload, {
      asked: 'whichAddress',
      email: address,
      locale: pageLanguage,
    })
    return
  }
  if (
    !found.row.isPrimary ||
    owner.deletedAt ||
    owner.erasedAt ||
    owner.memorializedAt
  ) {
    await sendHeldAddressNotice(payload, address)
    return
  }
  const waitLeft = await takeTurn(
    await createPayloadRequest({ payload: payload as Payload }),
    {
      account: owner.id,
      everyMs: DAY_MS,
      key: buildWhichAddressKey(owner.id),
    },
  )
  if (waitLeft > 0) return
  const locale = resolveEmailLocale(payload, {
    preferred: owner.preferredLocale,
  })
  await sendAuthMessage(payload, {
    email: address,
    kind: 'accountHere',
    locale,
    url: `${getSiteOrigin(payload)}${buildSignInPath(locale)}`,
  })
}

/**
 * Returns the `POST /which-address` endpoint of Better Auth
 * (`/api/auth/which-address` in the app), with no session: a person who forgot
 * which address they used enters one, `{ email }`. The answer is the same
 * whatever the address; only its inbox learns anything. An account's sign-in
 * address is told it has an account here; an added or closed account's address
 * gets the mail a sign-in with it would send; an address with no account is
 * told so, where the app has a captcha (`sendNoAccountNotice`). At most one
 * mail a day to an account's sign-in address, and one to its other addresses.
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
          return createRefusalResponse(
            400,
            'profile.refusals.fields.invalidEmail',
            'That does not look like an email address.',
          )
        }

        const pageLanguage = getPageLanguage(ctx.request)
        // Everything that depends on the address happens after the answer,
        // where the app sends mail after the response, so the answer takes
        // the same time whatever the address.
        await runTaskAfterResponse(payload, async () => {
          try {
            await answerAddress(payload, address, pageLanguage)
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
