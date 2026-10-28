import { verifyJWT } from 'better-auth/crypto'

import type { BasePayload } from 'payload'

import { requesterOf } from '../account/email-add-link'
import { emailLocaleFor } from '../email/context'
import type { User } from '../types'
import { sendAuthMessage } from './auth-mail'
import { authOf } from './instance'
import { unverifiedClaims } from './token-claims'

/** The page a verification mail opens, after the reader's locale. */
const PAGE = 'auth/verify-email'

/**
 * Sends the verification email, as Better Auth's
 * `emailVerification.sendVerificationEmail`, for a sign-up, a resend and a
 * change of address alike: a token with `updateTo` confirms a new address, any
 * other a sign-up. The email links to the app's page with the link's own token
 * and `callbackURL`, never to Better Auth's route, which verifies when anything
 * fetches it, a mail scanner included; the page says what confirming does and
 * waits for a press. Whoever reads the mail may not be the one who asked, so a
 * change names who did.
 */
export const sendVerificationMail = async (
  payload: BasePayload,
  {
    token,
    url,
    user,
  }: {
    token: string
    url: string
    /** The account; for a change, with the new address in place of its own. */
    user: { email: string; preferredLocale?: unknown }
  },
): Promise<void> => {
  const claims = unverifiedClaims(token)
  const changes = typeof claims?.updateTo === 'string'
  const locale = emailLocaleFor(payload, {
    preferred: user.preferredLocale,
    url,
  })

  await sendAuthMessage(payload, {
    email: user.email,
    kind: changes ? 'verifyChange' : 'verifySignup',
    locale,
    url: `${payload.config.serverURL}/${locale}/${PAGE}${url.slice(url.indexOf('?'))}`,
    values: {
      email: user.email,
      ...(changes
        ? { requester: requesterOf({ email: String(claims?.email) }) }
        : {}),
    },
  })
}

/**
 * Returns what a verification link would do, for its page to say before anyone
 * confirms: the address it confirms, who asked when it changes an account's
 * address, and Better Auth's route, which the press goes to. Nothing for a
 * token Better Auth did not sign or one that has run out, so a made-up token
 * learns nothing about any account.
 */
export const describeEmailVerification = async (
  payload: BasePayload,
  token: string,
): Promise<
  undefined | { action: string; email: string; requester?: string }
> => {
  const { secret } = await authOf(payload).$context
  const claims = await verifyJWT<{ email?: unknown; updateTo?: unknown }>(
    token,
    secret,
  )

  if (typeof claims?.email !== 'string') return undefined

  // Where the adapter mounts Better Auth's router.
  const action = `${payload.config.serverURL}${payload.config.routes.api}/auth/verify-email`

  if (typeof claims.updateTo !== 'string') {
    return { action, email: claims.email }
  }

  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    select: { email: true },
    where: { email: { equals: claims.email } },
  })

  const account = docs[0] as undefined | User

  if (!account) return undefined

  return { action, email: claims.updateTo, requester: requesterOf(account) }
}
