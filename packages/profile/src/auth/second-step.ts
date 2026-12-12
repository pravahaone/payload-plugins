import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth'
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

import type { BasePayload } from 'payload'

import { emailLocaleFor } from '../email/context'
import { profileMessages, type ProfileMessages } from '../messages'
import { profileOptions } from '../options'

/** The refusal's code, which the sign-in error page words. */
export const TWO_FACTOR_SIGN_IN_CODE = 'SIGN_IN_NEEDS_TWO_FACTORS'

/**
 * Returns whether an account has a passkey or a confirmed authenticator app: a
 * way in its mailbox alone cannot give. Such an account is never offered or
 * sent an emailed or texted code, and its emailed link and code are refused.
 */
export const hasStrongSecondStep = async (
  payload: BasePayload,
  userId: number | string,
): Promise<{ app: boolean; passkey: boolean }> => {
  const [passkeys, apps] = await Promise.all([
    payload.count({
      collection: 'passkeys',
      overrideAccess: true,
      where: { user: { equals: userId } },
    }),
    payload.count({
      collection: 'twoFactors',
      overrideAccess: true,
      where: {
        and: [
          { user: { equals: userId } },
          { verified: { not_equals: false } },
        ],
      },
    }),
  ])
  return { app: apps.totalDocs > 0, passkey: passkeys.totalDocs > 0 }
}

/**
 * Returns whether the mailbox alone is refused to an account: it has a passkey
 * or an app, and `twoFactor.emailAndTextFallback` is off.
 */
export const mailboxRefused = async (
  payload: BasePayload,
  userId: number | string,
): Promise<boolean> => {
  if (profileOptions(payload).twoFactor.emailAndTextFallback) return false
  const { app, passkey } = await hasStrongSecondStep(payload, userId)
  return app || passkey
}

/**
 * Returns the second steps a password sign-in offers, best first: the passkey
 * and the app the account has, and the emailed or texted code only where it has
 * neither, or `twoFactor.emailAndTextFallback` is on.
 */
const secondStepsOffered = (
  { app, passkey }: { app: boolean; passkey: boolean },
  fallback: boolean,
): string[] => {
  const strong = [...(passkey ? ['passkey'] : []), ...(app ? ['totp'] : [])]
  return fallback || strong.length === 0 ? [...strong, 'otp'] : strong
}

/**
 * Returns the refusal of a mailbox route to an account with a stronger way in.
 */
export const strongerWayInRefusal = async (
  payload: BasePayload,
  preferred: unknown,
): Promise<APIError> => {
  const messages = (await profileMessages(
    emailLocaleFor(payload, { preferred }),
  )) as ProfileMessages
  return new APIError('FORBIDDEN', {
    code: TWO_FACTOR_SIGN_IN_CODE,
    message: messages.profile.auth.oauthErrors.twoFactorsNeeded,
  })
}

/**
 * Returns the account midway through a password sign-in in this browser: its
 * password given, its second step not yet, as Better Auth's signed `two_factor`
 * cookie says.
 */
export const pendingSignInUser = async (
  ctx: GenericEndpointContext,
): Promise<string | undefined> => {
  const cookie = ctx.context.createAuthCookie('two_factor')
  const pending = await ctx.getSignedCookie(cookie.name, ctx.context.secret)
  if (!pending) return undefined
  const row = await ctx.context.internalAdapter.findVerificationValue(pending)
  return row && new Date(row.expiresAt) > new Date() ? row.value : undefined
}

/** Refused to turn two-step off where the site keeps it on for everyone. */
const TWO_FACTOR_REQUIRED_CODE = 'TWO_FACTOR_REQUIRED'

/** The routes that send or take an emailed or texted second-step code. */
const CODE_PATHS = new Set(['/two-factor/send-otp', '/two-factor/verify-otp'])

/**
 * Holds the second step to the best the account has. A password sign-in
 * answers with that one method alone, and the routes that send or take an
 * emailed or texted code refuse an account with a passkey or an app,
 * whether it is signed in or midway through signing in. The site's
 * `twoFactor.emailAndTextFallback` lifts both.
 */
export const secondStepPlugin = (
  getPayload: () => BasePayload,
): BetterAuthPlugin => ({
  id: 'pravaha-second-step',
  $ERROR_CODES: {
    [TWO_FACTOR_REQUIRED_CODE]: {
      code: TWO_FACTOR_REQUIRED_CODE,
      message: 'Two-step verification stays on for every account',
    },
    [TWO_FACTOR_SIGN_IN_CODE]: {
      code: TWO_FACTOR_SIGN_IN_CODE,
      message: 'This account signs in with its passkey or app',
    },
  },
  hooks: {
    before: [
      {
        // Two-step is turned on at a password sign-in where the site keeps
        // it on for everyone, or where the mailbox alone is refused to the
        // account: a password reset by mail must not open a passkey account.
        matcher: (ctx) => ctx.path === '/sign-in/email',
        handler: createAuthMiddleware(async (ctx) => {
          const payload = getPayload()
          const email =
            typeof ctx.body?.email === 'string' ? ctx.body.email : ''
          const found = await ctx.context.internalAdapter.findUserByEmail(
            email.trim().toLowerCase(),
          )
          if (
            !found ||
            (found.user as { twoFactorEnabled?: boolean }).twoFactorEnabled
          ) {
            return
          }
          if (
            profileOptions(payload).twoFactor.mode !== 'mandatory' &&
            !(await mailboxRefused(payload, found.user.id))
          ) {
            return
          }
          await payload.db.updateOne({
            collection: 'users',
            data: { twoFactorEnabled: true },
            returning: false,
            where: { id: { equals: found.user.id } },
          })
        }),
      },
      {
        matcher: (ctx) => ctx.path === '/two-factor/disable',
        handler: createAuthMiddleware(() => {
          if (profileOptions(getPayload()).twoFactor.mode !== 'mandatory') {
            return Promise.resolve()
          }
          throw new APIError('FORBIDDEN', {
            code: TWO_FACTOR_REQUIRED_CODE,
            message: TWO_FACTOR_REQUIRED_CODE,
          })
        }),
      },
      {
        matcher: (ctx) => CODE_PATHS.has(ctx.path ?? ''),
        handler: createAuthMiddleware(async (ctx) => {
          const userId =
            (await getSessionFromCtx(ctx))?.user.id ??
            (await pendingSignInUser(ctx))
          // Nobody to check: the route refuses it itself.
          if (!userId) return

          const payload = getPayload()
          if (!(await mailboxRefused(payload, userId))) return
          const user = await ctx.context.internalAdapter.findUserById(userId)
          throw await strongerWayInRefusal(
            payload,
            (user as { preferredLocale?: unknown } | null)?.preferredLocale,
          )
        }),
      },
    ],
    after: [
      {
        matcher: (ctx) => ctx.path === '/sign-in/email',
        handler: createAuthMiddleware(async (ctx) => {
          const returned = ctx.context.returned as
            | undefined
            | { twoFactorRedirect?: boolean }
          if (returned?.twoFactorRedirect !== true) return
          const email =
            typeof ctx.body?.email === 'string' ? ctx.body.email : ''
          const found = await ctx.context.internalAdapter.findUserByEmail(
            email.trim().toLowerCase(),
          )
          if (!found) return
          const payload = getPayload()
          const methods = secondStepsOffered(
            await hasStrongSecondStep(payload, found.user.id),
            profileOptions(payload).twoFactor.emailAndTextFallback,
          )
          return ctx.json({ ...returned, twoFactorMethods: methods })
        }),
      },
    ],
  },
})
