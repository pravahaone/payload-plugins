import type { BetterAuthPlugin, GenericEndpointContext } from 'better-auth'
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

import type { BasePayload, PayloadRequest } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import { isSiteLocale } from '@pravahaone/shared/payload'

import { resolveEmailLocale } from '../email/email-locale'
import { isMailboxRefusedTo } from '../lib/ways-in'
import { getProfileMessages, type ProfileMessages } from '../messages'
import { getProfileOptions } from '../options'

/** The refusal's code, which the sign-in error page words. */
export const TWO_FACTOR_SIGN_IN_CODE = 'SIGN_IN_NEEDS_TWO_FACTORS'

/**
 * Returns whether an account has a passkey or a confirmed authenticator app: a
 * way in its mailbox alone cannot give. Such an account is never offered or
 * sent an emailed or texted code, and its emailed link and code are refused.
 * Pass `req` to read inside its transaction.
 */
export const getStrongSecondSteps = async (
  payload: BasePayload,
  userId: number | string,
  req?: PayloadRequest,
): Promise<{ app: boolean; passkey: boolean }> => {
  const [passkeys, apps] = await Promise.all([
    payload.count({
      collection: 'passkeys',
      overrideAccess: true,
      req,
      where: { user: { equals: userId } },
    }),
    payload.count({
      collection: 'twoFactors',
      overrideAccess: true,
      req,
      where: {
        and: [
          { user: { equals: userId } },
          { verified: { not_equals: false } },
        ],
      },
    }),
  ])
  return {
    app: apps.totalDocs > 0,
    // A way the site turned off is not held.
    passkey:
      getProfileOptions(payload).signIn.passkey && passkeys.totalDocs > 0,
  }
}

/**
 * Returns whether the mailbox alone is refused to an account
 * (`isMailboxRefusedTo`), from what the account has now: its passkey and app,
 * its password and its linked provider sign-ins.
 */
export const isMailboxRefused = async (
  payload: BasePayload,
  userId: number | string,
): Promise<boolean> => {
  const fallback = getProfileOptions(payload).twoFactor.emailAndTextFallback
  if (fallback) return false
  const steps = await getStrongSecondSteps(payload, userId)
  if (!steps.app && !steps.passkey) return false
  // A passkey is a whole way in; only an app needs the accounts read.
  if (steps.passkey) return true
  const accounts = (
    await payload.find({
      collection: 'accounts',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      select: { password: true, providerId: true },
      where: { user: { equals: userId } },
    })
  ).docs as { password?: null | string; providerId?: string }[]
  return isMailboxRefusedTo({
    ...steps,
    fallback,
    // A way the site turned off is not held.
    password:
      getProfileOptions(payload).signIn.password &&
      accounts.some(
        (row) => row.providerId === 'credential' && Boolean(row.password),
      ),
    provider: accounts.some((row) => row.providerId !== 'credential'),
  })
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
 * Returns the refusal of a mailbox route to an account with a stronger way in,
 * in the language of the page that asked (`Content-Language`, which the app's
 * auth client sends), else the account's, else the app's default.
 */
export const createStrongerMethodRefusal = async (
  payload: BasePayload,
  { headers, preferred }: { headers?: Headers | null; preferred?: unknown },
): Promise<APIError> => {
  const page = headers?.get('content-language')?.split(',')[0]?.trim()
  const messages = (await getProfileMessages(
    isSiteLocale(payload, page)
      ? page
      : resolveEmailLocale(payload, { preferred }),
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
export const getPendingSignInUser = async (
  ctx: GenericEndpointContext,
): Promise<string | undefined> => {
  const cookie = ctx.context.createAuthCookie('two_factor')
  const pending = await ctx.getSignedCookie(cookie.name, ctx.context.secret)
  if (!pending) return undefined
  const row = await ctx.context.internalAdapter.findVerificationValue(pending)
  return row && new Date(row.expiresAt) > new Date() ? row.value : undefined
}

/**
 * Turns two-step on at a password sign-in where `twoFactor.mode` is
 * `'mandatory'`, or where the mailbox alone is refused to the account: a
 * password reset by mail must not open a passkey account. It runs after Better
 * Auth has accepted the password, so a wrong one changes nothing, and before
 * the `twoFactor` plugin's own after-hook, which then holds the sign-in to its
 * second step. Registered before `twoFactor` for that reason. A sign-in by
 * passkey turns it on too, and is held to no further step.
 */
export const secondStepOnPlugin = (
  getPayload: () => BasePayload,
): BetterAuthPlugin => ({
  id: 'pravaha-second-step-on',
  hooks: {
    after: [
      {
        matcher: (ctx) => ctx.path === '/sign-in/email',
        handler: createAuthMiddleware(async (ctx) => {
          // No new session: the password was refused.
          const signedIn = ctx.context.newSession
          if (
            !signedIn ||
            (signedIn.user as { twoFactorEnabled?: boolean }).twoFactorEnabled
          ) {
            return
          }
          const payload = getPayload()
          if (
            getProfileOptions(payload).twoFactor.mode !== 'mandatory' &&
            !(await isMailboxRefused(payload, signedIn.user.id))
          ) {
            return
          }
          await payload.db.updateOne({
            collection: 'users',
            data: { twoFactorEnabled: true },
            returning: false,
            where: { id: { equals: signedIn.user.id } },
          })
          // The `twoFactor` plugin reads the flag from the new session.
          ctx.context.setNewSession({
            ...signedIn,
            user: { ...signedIn.user, twoFactorEnabled: true },
          })
        }),
      },
      {
        // A passkey that signs the account in is its second step, also
        // where its row was written past the passkeys collection's hooks.
        matcher: (ctx) => ctx.path === '/passkey/verify-authentication',
        handler: createAuthMiddleware(async (ctx) => {
          const signedIn = ctx.context.newSession
          if (
            !signedIn ||
            (signedIn.user as { twoFactorEnabled?: boolean }).twoFactorEnabled
          ) {
            return
          }
          await getPayload().db.updateOne({
            collection: 'users',
            data: { twoFactorEnabled: true },
            returning: false,
            where: { id: { equals: signedIn.user.id } },
          })
        }),
      },
    ],
  },
})

/**
 * The refusal's code for turning two-step off when `twoFactor.mode` is
 * `'mandatory'`.
 */
const TWO_FACTOR_REQUIRED_CODE = 'TWO_FACTOR_REQUIRED'

/**
 * The refusal's code when a second-step code could not be sent, which the
 * page words.
 */
const CODE_NOT_SENT = 'TWO_FACTOR_CODE_NOT_SENT'

/**
 * The requests whose second-step code no provider took, by their Better Auth
 * context.
 */
const codesNotSent = new WeakSet<object>()

/**
 * Marks the request whose second-step code could not be sent, by the
 * context `sendOTP` is given, so its answer says so: Better Auth catches a
 * throw from `sendOTP` and answers that the code was sent.
 */
export const setCodeNotSentFlag = (ctx: undefined | { context: object }) => {
  if (ctx) codesNotSent.add(ctx.context)
}

/** The routes that send or take an emailed or texted second-step code. */
const CODE_PATHS = new Set(['/two-factor/send-otp', '/two-factor/verify-otp'])

/**
 * Holds the second step to the best the account has. A password sign-in
 * answers with that one method alone, and the routes that send or take an
 * emailed or texted code refuse an account with a passkey or an app,
 * whether it is signed in or midway through signing in.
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
    [CODE_NOT_SENT]: {
      code: CODE_NOT_SENT,
      message: 'The code could not be sent',
    },
  },
  endpoints: {
    // What the second-step page draws from, for the sign-in pending in this
    // browser: the same list the sign-in's own answer carried, so a page
    // that lost it, and a client that keeps none, read it here. It is read
    // by the signed second-step cookie alone, so it tells a stranger nothing.
    getSecondSteps: createAuthEndpoint(
      '/two-factor/methods',
      { method: 'GET' },
      async (ctx) => {
        const userId = await getPendingSignInUser(ctx)
        if (!userId) return ctx.json({ backupCodes: false, methods: [] })
        const payload = getPayload()
        const steps = await getStrongSecondSteps(payload, userId)
        return ctx.json({
          // Backup codes are made with the app, and only then.
          backupCodes: steps.app,
          methods: secondStepsOffered(
            steps,
            getProfileOptions(payload).twoFactor.emailAndTextFallback,
          ),
        })
      },
    ),
  },
  hooks: {
    before: [
      {
        matcher: (ctx) => ctx.path === '/two-factor/disable',
        handler: createAuthMiddleware(() => {
          if (getProfileOptions(getPayload()).twoFactor.mode !== 'mandatory') {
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
            (await getPendingSignInUser(ctx))
          // Nobody to check: the route refuses it itself.
          if (!userId) return

          const payload = getPayload()
          if (!(await isMailboxRefused(payload, userId))) return
          const user = await ctx.context.internalAdapter.findUserById(userId)
          throw await createStrongerMethodRefusal(payload, {
            headers: ctx.headers,
            preferred: (user as { preferredLocale?: unknown } | null)
              ?.preferredLocale,
          })
        }),
      },
    ],
    after: [
      {
        matcher: (ctx) => ctx.path === '/two-factor/send-otp',
        handler: createAuthMiddleware((ctx) => {
          if (!codesNotSent.has(ctx.context)) return Promise.resolve()
          // server-string: the code alone, which the page words
          throw new APIError('BAD_GATEWAY', {
            code: CODE_NOT_SENT,
            message: CODE_NOT_SENT,
          })
        }),
      },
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
            normalizeEmail(email),
          )
          if (!found) return
          const payload = getPayload()
          const methods = secondStepsOffered(
            await getStrongSecondSteps(payload, found.user.id),
            getProfileOptions(payload).twoFactor.emailAndTextFallback,
          )
          return ctx.json({ ...returned, twoFactorMethods: methods })
        }),
      },
    ],
  },
})
