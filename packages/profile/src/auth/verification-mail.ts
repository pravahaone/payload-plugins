import { verifyJWT } from 'better-auth/crypto'

import type { BasePayload } from 'payload'

import { getMaskedRequester } from '../account/email-add-link'
import { resolveEmailLocale } from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'
import type { User } from '../types'
import { sendAuthMessage } from './auth-mail'
import { getAuth } from './instance'
import { takeMailTurn } from './mail-turn'
import { decodeUnverifiedClaims } from './token-claims'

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
 * change names who did. A sign-up's link a visitor asks for goes once a minute
 * for each account; one the site's own code asks for always goes. One sent
 * because a sign-in was refused says so, in that same turn: the account may be
 * weeks old, and the sign-up's words would not be true.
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
    user: { email: string; id?: number | string; preferredLocale?: unknown }
  },
  {
    atSignIn = false,
    fromVisitor = false,
  }: { atSignIn?: boolean; fromVisitor?: boolean } = {},
): Promise<void> => {
  const claims = decodeUnverifiedClaims(token)
  const changes = typeof claims?.updateTo === 'string'
  if (
    fromVisitor &&
    !changes &&
    user.id !== undefined &&
    !(await takeMailTurn(payload, { account: user.id, kind: 'verifySignup' }))
  ) {
    return
  }
  const locale = resolveEmailLocale(payload, {
    preferred: user.preferredLocale,
    url,
  })

  await sendAuthMessage(payload, {
    email: user.email,
    kind: changes ? 'verifyChange' : atSignIn ? 'verifySignIn' : 'verifySignup',
    locale,
    url: `${getSiteOrigin(payload)}/${locale}/${PAGE}${url.slice(url.indexOf('?'))}`,
    values: {
      email: user.email,
      ...(changes
        ? { requester: getMaskedRequester({ email: String(claims?.email) }) }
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
  const { secret } = await getAuth(payload).$context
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

  const account = (await payload.findOne({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    select: { email: true },
    where: { email: { equals: claims.email } },
  })) as null | User

  if (!account) return undefined

  return {
    action,
    email: claims.updateTo,
    requester: getMaskedRequester(account),
  }
}
