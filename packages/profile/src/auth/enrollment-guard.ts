import type { BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

import { getEnrollmentEligibility } from '../lib/enrollment-eligibility'

/** The endpoints that bind a new second factor or passkey to an account. */
const ENROLLMENT_PATHS = new Set([
  '/two-factor/enable',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
])

/**
 * Refuses to enroll a second factor or register a passkey until the account
 * may: a verified email and a first factor that is not mailbox possession
 * (`getEnrollmentEligibility`, which says why). The account page shows the
 * same rule before offering either; this is where it holds, for any caller.
 *
 * `twoFactor({ allowPasswordless: true })` lets an account with no password
 * enroll, which is right for a Google- or passkey-only member and wrong for
 * one whose only way in is the mailbox; this closes that gap on the server.
 * The refusal names its reason by code (`ENROLLMENT_EMAIL_UNVERIFIED`,
 * `ENROLLMENT_NO_FIRST_FACTOR`) with a 403, which the screens word as a
 * permission refusal.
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
          if (!session) return

          const userId = session.user.id
          const [accounts, passkeyCount] = await Promise.all([
            ctx.context.internalAdapter.findAccounts(userId),
            ctx.context.adapter.count({
              model: 'passkey',
              where: [{ field: 'userId', value: userId }],
            }),
          ])
          const { reason } = getEnrollmentEligibility({
            accounts,
            emailVerified: Boolean(session.user.emailVerified),
            passkeyCount,
          })

          if (reason === 'email-unverified') {
            throw new APIError('FORBIDDEN', {
              code: 'ENROLLMENT_EMAIL_UNVERIFIED',
              message: 'ENROLLMENT_EMAIL_UNVERIFIED',
            })
          }
          if (reason === 'no-first-factor') {
            throw new APIError('FORBIDDEN', {
              code: 'ENROLLMENT_NO_FIRST_FACTOR',
              message: 'ENROLLMENT_NO_FIRST_FACTOR',
            })
          }
        }),
      },
    ],
  },
})
