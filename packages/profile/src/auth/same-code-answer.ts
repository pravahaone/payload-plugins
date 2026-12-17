import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api'

/**
 * The answers only an address with a stored code gets: after too many wrong
 * codes, and once the code has expired. An address with no account has no
 * stored code, and always gets `INVALID_OTP`.
 */
const TELLS_AN_ACCOUNT: ReadonlySet<string> = new Set([
  'OTP_EXPIRED',
  'TOO_MANY_ATTEMPTS',
])

/** Whether the route checks an emailed code. */
const checksEmailedCode = (path: string | undefined): boolean =>
  path === '/sign-in/email-otp' || Boolean(path?.startsWith('/email-otp/'))

/**
 * Returns a Better Auth plugin that answers a wrong, used-up or expired
 * emailed code alike, `400 INVALID_OTP`, so the answer does not tell an
 * address with an account from one without. Listed before the plugin that
 * words refusals, which then words this one.
 */
export const sameCodeAnswerPlugin = (): BetterAuthPlugin => ({
  id: 'pravaha-same-code-answer',
  hooks: {
    after: [
      {
        matcher: (ctx) => checksEmailedCode(ctx.path),
        handler: createAuthMiddleware((ctx) => {
          const returned = ctx.context.returned
          const code = isAPIError(returned)
            ? (returned.body as { code?: unknown } | undefined)?.code
            : undefined
          if (typeof code !== 'string' || !TELLS_AN_ACCOUNT.has(code)) {
            return Promise.resolve()
          }
          throw APIError.from('BAD_REQUEST', {
            code: 'INVALID_OTP',
            message: 'Invalid OTP',
          })
        }),
      },
    ],
  },
  // An after hook sets the body only: over HTTP, the response keeps the
  // route's status, which is 403 after too many codes.
  onResponse: async (response) => {
    if (response.status !== 403) return
    const body = (await response
      .clone()
      .json()
      .catch(() => undefined)) as { code?: unknown } | undefined
    if (body?.code !== 'INVALID_OTP') return
    return {
      response: new Response(response.body, {
        headers: response.headers,
        status: 400,
      }),
    }
  },
})
