import type { BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

/** The endpoints that bind a new second factor or passkey to an account. */
const ENROLLMENT_PATHS = new Set([
  '/two-factor/enable',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
])

/**
 * Refuses to enroll a second factor or register a passkey until the account's
 * email is verified (`getEnrollmentEligibility`). The account page shows the
 * same rule before offering either; this is where it holds, for any caller.
 * The refusal is `ENROLLMENT_EMAIL_UNVERIFIED` with a 403, which the screens
 * word as a permission refusal.
 */
export const enrollmentGuardPlugin = (): BetterAuthPlugin => ({
  id: 'pravaha-enrollment-guard',
  hooks: {
    before: [
      {
        matcher: (ctx) => ENROLLMENT_PATHS.has(ctx.path ?? ''),
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx)
          // No session: the endpoint's own middleware refuses it.
          if (!session || session.user.emailVerified) return
          throw new APIError('FORBIDDEN', {
            code: 'ENROLLMENT_EMAIL_UNVERIFIED',
            message: 'ENROLLMENT_EMAIL_UNVERIFIED',
          })
        }),
      },
    ],
  },
})
