import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { isPasswordCompromised } from 'better-auth/plugins'

import type { BasePayload } from 'payload'

import { COMMON_PASSWORDS } from './common-passwords'
import { hashPassword, needsRehash, verifyPassword } from './password-hash'

/** The routes that set a password, and the body field each takes it in. */
const SETS_PASSWORD: Readonly<Record<string, 'newPassword' | 'password'>> = {
  '/change-password': 'newPassword',
  '/email-otp/reset-password': 'password',
  '/reset-password': 'newPassword',
  '/sign-up/email': 'password',
}

/**
 * Whether a new password is refused: a common one, or with `breached` one
 * Have I Been Pwned knows. A failed check is passed to `failed` and the
 * password accepted.
 */
export const refusesPassword = async (
  password: string,
  breached: boolean,
  failed: (error: unknown) => void,
): Promise<boolean> => {
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return true
  if (!breached) return false
  try {
    return await isPasswordCompromised(password)
  } catch (error) {
    failed(error)
    return false
  }
}

/**
 * Refuses a common password, and with `breached` one the breached-password
 * service (Have I Been Pwned) knows, wherever a password is set or changed,
 * never at sign-in. The service is sent the first five characters of the
 * password's SHA-1; when it cannot be reached the password is accepted and
 * the failure logged. The refusal is Better Auth's own
 * `PASSWORD_COMPROMISED`, which the sign-in screens show on the field.
 */
export const passwordPolicyPlugin = ({
  breached,
}: {
  breached: boolean
}): BetterAuthPlugin => ({
  id: 'pravaha-password-policy',
  hooks: {
    before: [
      {
        matcher: (ctx) => Boolean(ctx.path && ctx.path in SETS_PASSWORD),
        handler: createAuthMiddleware(async (ctx) => {
          const field = SETS_PASSWORD[ctx.path ?? '']!
          const password = (ctx.body as Record<string, unknown> | undefined)?.[
            field
          ]
          if (typeof password !== 'string') return
          if (
            await refusesPassword(password, breached, (error) =>
              ctx.context.logger.error(
                'The breached-password check failed; the password was accepted',
                error,
              ),
            )
          ) {
            // Worded by `errorLanguagePlugin` from the code.
            throw new APIError('BAD_REQUEST', {
              code: 'PASSWORD_COMPROMISED',
              message: 'PASSWORD_COMPROMISED',
            })
          }
        }),
      },
    ],
  },
})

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
