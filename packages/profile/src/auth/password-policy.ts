import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { isPasswordCompromised } from 'better-auth/plugins'

import type { BasePayload } from 'payload'

import { COMMON_PASSWORDS } from './common-passwords'
import type { AuthDeps } from './database-hooks'
import { hashPassword, needsRehash, verifyPassword } from './password-hash'
import { createAuthErrorTranslator } from './resolve-error-language'

/** The routes that set a password, and the body field each takes it in. */
const SETS_PASSWORD: Readonly<Record<string, 'newPassword' | 'password'>> = {
  '/change-password': 'newPassword',
  '/email-otp/reset-password': 'password',
  '/reset-password': 'newPassword',
  '/sign-up/email': 'password',
}

/**
 * How long the breached-password service is given to answer. Better Auth
 * sets no limit; a check that takes longer has failed.
 */
export const PASSWORD_CHECK_TIMEOUT_MS = 5_000

/**
 * Returns the code a new password is refused with, or undefined when it is
 * accepted. A common password is refused before any service is asked. With
 * `breached`, the breached-password service (Have I Been Pwned) is asked
 * next; a check that fails or passes `PASSWORD_CHECK_TIMEOUT_MS` is passed
 * to `failed` and refuses the password as `PASSWORD_CHECK_UNAVAILABLE`,
 * unless `breached` is `'bestEffort'`, which accepts it.
 */
export const getPasswordRefusalCode = async (
  password: string,
  breached: boolean | 'bestEffort',
  failed: (error: unknown) => void,
): Promise<
  'PASSWORD_CHECK_UNAVAILABLE' | 'PASSWORD_COMPROMISED' | undefined
> => {
  if (COMMON_PASSWORDS.has(password.toLowerCase()))
    return 'PASSWORD_COMPROMISED'
  if (!breached) return undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const known = await Promise.race([
      isPasswordCompromised(password),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                `The breached-password service did not answer within ${PASSWORD_CHECK_TIMEOUT_MS} ms`,
              ),
            ),
          PASSWORD_CHECK_TIMEOUT_MS,
        )
      }),
    ])
    return known ? 'PASSWORD_COMPROMISED' : undefined
  } catch (error) {
    failed(error)
    return breached === 'bestEffort' ? undefined : 'PASSWORD_CHECK_UNAVAILABLE'
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Refuses a common password, and with `auth.breachedPasswords` one the
 * breached-password service (Have I Been Pwned) knows, wherever a password
 * is set or changed, never at sign-in. The service is sent the first five
 * characters of the password's SHA-1. A known password is refused as
 * `PASSWORD_COMPROMISED`, which the sign-in screens show on the field. Each
 * refusal is worded in the request's language.
 *
 * When the service fails or does not answer in time, the failure is logged
 * and, unless the option is `'bestEffort'`, the request is refused with a
 * 503 as `PASSWORD_CHECK_UNAVAILABLE`, which asks the person to try again
 * later: nothing is known to be wrong with the password.
 */
export const passwordPolicyPlugin = (
  deps: Pick<AuthDeps, 'getPayload' | 'options'>,
): BetterAuthPlugin => {
  const breached = deps.options.auth.breachedPasswords
  const word = createAuthErrorTranslator(deps)
  return {
    id: 'pravaha-password-policy',
    hooks: {
      before: [
        {
          matcher: (ctx) => Boolean(ctx.path && ctx.path in SETS_PASSWORD),
          handler: createAuthMiddleware(async (ctx) => {
            const field = SETS_PASSWORD[ctx.path ?? '']!
            const password = (
              ctx.body as Record<string, unknown> | undefined
            )?.[field]
            if (typeof password !== 'string') return
            const refusal = await getPasswordRefusalCode(
              password,
              breached,
              (error) =>
                ctx.context.logger.error(
                  breached === 'bestEffort'
                    ? 'The breached-password check failed; the password was accepted'
                    : 'The breached-password check failed; the password was refused',
                  error,
                ),
            )
            if (!refusal) return
            // server-string: worded in the request's language, with its code
            throw new APIError(
              refusal === 'PASSWORD_COMPROMISED'
                ? 'BAD_REQUEST'
                : 'SERVICE_UNAVAILABLE',
              { code: refusal, message: word(refusal, ctx.headers) },
            )
          }),
        },
      ],
    },
  }
}

/**
 * Returns Better Auth's `emailAndPassword.password`: scrypt at today's cost. A
 * password whose hash was made at a lower cost is hashed again once it is
 * verified, written straight to the row so the password-changed mail is
 * not sent.
 */
export const passwordHasher = (getPayload: () => BasePayload) => ({
  hash: hashPassword,
  verify: async (data: { hash: string; password: string }) => {
    const valid = await verifyPassword(data)
    if (valid && needsRehash(data.hash)) {
      const payload = getPayload()
      try {
        await payload.db.updateOne({
          collection: 'accounts',
          data: { password: await hashPassword(data.password) },
          returning: false,
          where: { password: { equals: data.hash } },
        })
      } catch (error) {
        payload.logger.error({
          err: error,
          msg: 'Failed to store a password hash at the new cost',
        })
      }
    }
    return valid
  },
})
