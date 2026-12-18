import { createHash } from 'node:crypto'

import type { BasePayload } from 'payload'

import { getAuth } from './instance'
import { findAccountIDByEmail } from './mail-turn'

/** The page a sign-in mail opens, after the locale. An app opens it too. */
export const SIGN_IN_LINK_PAGE = 'auth/sign-in-link'

/**
 * Returns a link's token as it is stored, as Better Auth's own `'hashed'`
 * writes it. The plugin is given this function, so the page reads a link
 * by the key the route spends it by.
 */
export const hashSignInLinkToken = (token: string): Promise<string> =>
  Promise.resolve(createHash('sha256').update(token).digest('base64url'))

/**
 * Returns what a sign-in link would do, for its page to say before anyone
 * presses: the address it signs in, whether that makes a new account, and
 * Better Auth's route, which the press goes to. The link is read and not
 * spent. Nothing for a link that was used, has run out or was made up, so a
 * made-up token learns nothing about any account.
 */
export const describeSignInLink = async (
  payload: BasePayload,
  token: string,
): Promise<undefined | { action: string; email: string; signsUp: boolean }> => {
  if (!token) return undefined
  const { internalAdapter } = await getAuth(payload).$context
  const pending = await internalAdapter.findVerificationValue(
    `magic-link:${await hashSignInLinkToken(token)}`,
  )
  if (!pending || new Date(pending.expiresAt).getTime() <= Date.now()) {
    return undefined
  }
  const email = readEmail(pending.value)
  if (!email) return undefined
  return {
    action: `${payload.config.serverURL}${payload.config.routes.api}/auth/magic-link/verify`,
    email,
    signsUp: (await findAccountIDByEmail(payload, email)) === undefined,
  }
}

/** Returns the address a stored link names, if the row is a link's. */
const readEmail = (value: string): string | undefined => {
  try {
    const record = JSON.parse(value) as { email?: unknown; type?: unknown }
    return record.type === 'magic-link' && typeof record.email === 'string'
      ? record.email
      : undefined
  } catch {
    return undefined
  }
}
