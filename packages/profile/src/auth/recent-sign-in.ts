import { BASE_ERROR_CODES, type BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

/**
 * How recent a sign-in a change to how an account is reached or recovered
 * needs, in seconds: Better Auth's `session.freshAge`, which its own unlink
 * and passkey enrollment read too.
 */
export const RECENT_SIGN_IN_SECONDS = 10 * 60

/** Returns whether a session is fresh, as `freshSessionMiddleware` decides. */
export const signedInRecently = (
  session: { createdAt: Date | string },
  freshAge: number,
): boolean =>
  freshAge === 0 ||
  Date.now() - new Date(session.createdAt).getTime() < freshAge * 1000

/**
 * Better Auth's routes that change how an account is reached and ask for a
 * session alone. Unlinking a provider and enrolling a passkey ask for a
 * recent sign-in themselves, and changing a password for the current one.
 * The two-factor routes ask for the password, but not of an account without
 * one (`allowPasswordless`); turning it on, or reading its secret or new
 * backup codes, is a second factor in the hands of whoever holds the session.
 */
const SESSION_ONLY_PATHS = new Set([
  '/link-social',
  '/passkey/delete-passkey',
  '/two-factor/disable',
  '/two-factor/enable',
  '/two-factor/generate-backup-codes',
  '/two-factor/get-totp-uri',
])

/**
 * Holds those routes to a recent sign-in, refused as Better Auth refuses its
 * own (`SESSION_NOT_FRESH`), so one answer on the page serves both.
 */
export const recentSignInPlugin = (): BetterAuthPlugin => ({
  id: 'pravaha-recent-sign-in',
  hooks: {
    before: [
      {
        matcher: (ctx) => SESSION_ONLY_PATHS.has(ctx.path ?? ''),
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx)
          // No session: the route's own middleware refuses it.
          if (!session) return

          // Two-factor's routes take the password where there is one.
          if (ctx.path?.startsWith('/two-factor/')) {
            const credential =
              await ctx.context.internalAdapter.findCredentialAccount(
                session.user.id,
              )
            if (credential?.password) return
          }

          if (
            !signedInRecently(
              session.session,
              ctx.context.sessionConfig.freshAge,
            )
          ) {
            const { code, message } = BASE_ERROR_CODES.SESSION_NOT_FRESH
            throw new APIError('FORBIDDEN', { code, message })
          }
        }),
      },
    ],
  },
})
