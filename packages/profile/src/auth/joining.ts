import type { BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'
import { deleteSessionCookie } from 'better-auth/cookies'
import { verifyProviderIdToken } from 'better-auth/oauth2'
import * as z from 'zod'

import type { BasePayload } from 'payload'

import { deleteUnfinishedAccount } from '../account/unfinished-account'
import { getEmailOwner } from '../account/user-emails'
import { resolveEmailLocale } from '../email/email-locale'
import { buildFinishJoiningPath } from '../lib/build-finish-joining-path'
import { setTermsAcceptance } from './build-terms-acceptance'
import type { AuthDeps } from './database-hooks'
import { TERMS_NOT_ACCEPTED_CODE } from './magic-link-guard'
import { queueWelcomeMail, type JoinedWay } from './welcome-mail'

/** The refusal an unfinished account meets on any other endpoint. */
const JOINING_UNFINISHED = {
  code: 'JOINING_UNFINISHED',
  message: 'Please finish joining first.',
}

/** The refusal a finished account meets on the two joining endpoints. */
const JOINING_FINISHED_CODE = 'JOINING_FINISHED'

/**
 * The paths an unfinished account may call: its own session, signing out,
 * the two endpoints that end the step, and the paths that start a session
 * without acting on the one in the cookie, so its owner can still sign in
 * another way. Any other path is refused, one a later plugin adds included.
 */
export const OPEN_TO_UNFINISHED = new Set([
  '/get-session',
  '/sign-out',
  '/join/finish',
  '/join/discard',
  '/ok',
  '/error',
  '/sign-in/social',
  '/callback/:id',
  '/sign-in/email',
  '/sign-up/email',
  '/sign-in/magic-link',
  '/magic-link/verify',
  '/sign-in/email-otp',
  '/email-otp/send-verification-otp',
  '/passkey/generate-authenticate-options',
  '/passkey/verify-authentication',
  '/two-factor/methods',
  '/two-factor/send-otp',
  '/two-factor/verify-otp',
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
  '/request-password-reset',
  '/reset-password',
  '/reset-password/:token',
  '/email-otp/request-password-reset',
  '/email-otp/reset-password',
  '/forget-password/email-otp',
  '/email-otp/check-verification-otp',
  '/email-otp/verify-email',
  '/verify-email',
  '/which-address',
])

/** What an app's connect with a provider's ID token sends. */
type LinkBody = {
  idToken?: { nonce?: string; token?: string }
  provider?: string
}

/** What a sign-up with a password sends, as far as the step reads it. */
type SignUpBody = { acceptedTerms?: unknown; email?: unknown }

/** A session's user, as far as the joining step reads it. */
type JoiningUser = {
  id: string
  joinUnfinished?: boolean | null
  preferredLocale?: null | string
}

/**
 * Returns whether a route is a provider's: its callback in a browser, or an
 * app's sign-in with the provider's ID token. An account such a route makes
 * is unfinished.
 */
export const isProviderRoute = (
  route: null | undefined | { path?: string },
): boolean =>
  route?.path === '/sign-in/social' ||
  Boolean(route?.path?.startsWith('/callback/'))

/**
 * Returns the path in the app an address names, where it is one: a path
 * as it stands, or an address on the site's own origin without the origin.
 */
const getAppPath = (address: string, origin?: string): string | undefined => {
  if (address.startsWith('/') && !address.startsWith('//')) return address
  return origin && address.startsWith(`${origin}/`)
    ? address.slice(origin.length)
    : undefined
}

/** Returns the site's language a path in the app starts with, if any. */
const getPathLocale = (
  payload: BasePayload,
  path: string,
): string | undefined => {
  const first = path.split(/[/?#]/).find(Boolean)
  const codes = payload.config.localization
    ? payload.config.localization.localeCodes
    : []
  return first && codes.includes(first) ? first : undefined
}

/** Returns the provider an account joined with, for the welcome mail. */
const getJoinedProvider = async (
  payload: BasePayload,
  userId: string,
): Promise<JoinedWay | undefined> => {
  const { docs } = await payload.find({
    collection: 'accounts',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    select: { providerId: true },
    where: { user: { equals: userId } },
  })
  const providers = new Set<unknown>(docs.map((row) => row.providerId))
  return providers.has('apple')
    ? 'apple'
    : providers.has('google')
      ? 'google'
      : undefined
}

/**
 * Holds an account a provider made until its owner accepts the terms. The
 * mark is `users.joinUnfinished`, set by the user's create hook on a
 * provider's route and never read from a client, so a press on the sign-in
 * page, a press on the sign-up page and an app's ID token behave the same.
 *
 * - Every endpoint but `OPEN_TO_UNFINISHED` refuses an unfinished account
 *   with 403 `JOINING_UNFINISHED`.
 * - A browser press that ends in a session for one is sent to the finish
 *   step, with the address the press asked for as where to go next.
 * - `POST /join/finish` with `acceptedTerms: true` records the acceptance
 *   as a sign-up does, clears the mark and queues the welcome mail.
 * - `POST /join/discard` deletes the unfinished account with its provider
 *   row and its sessions, so its owner can sign in to another account.
 * - A sign-up with a password for its address replaces it.
 * - A member who connects the provider from their own account takes the
 *   unfinished account's place: it is deleted, here for an app's ID token
 *   and in `validateUserInfo` for a press in a browser.
 */
export const joiningPlugin = ({
  currentTermsVersion,
  getPayload,
  options,
}: AuthDeps): BetterAuthPlugin => ({
  id: 'pravaha-joining',
  $ERROR_CODES: { JOINING_UNFINISHED },
  endpoints: {
    discardJoining: createAuthEndpoint(
      '/join/discard',
      { method: 'POST' },
      async (ctx) => {
        const session = await getSessionFromCtx(ctx)
        if (!session) throw new APIError('UNAUTHORIZED')
        const user = session.user as JoiningUser
        if (!user.joinUnfinished) {
          throw new APIError('FORBIDDEN', {
            code: JOINING_FINISHED_CODE,
            message: JOINING_FINISHED_CODE,
          })
        }
        // Through Payload, so the hooks on `users` run; the auth adapter
        // deletes the provider row and the sessions with it.
        await getPayload().delete({
          id: user.id,
          collection: 'users',
          overrideAccess: true,
        })
        deleteSessionCookie(ctx)
        return ctx.json({ status: true })
      },
    ),
    finishJoining: createAuthEndpoint(
      '/join/finish',
      {
        body: z.object({ acceptedTerms: z.boolean().optional() }),
        method: 'POST',
      },
      async (ctx) => {
        const session = await getSessionFromCtx(ctx)
        if (!session) throw new APIError('UNAUTHORIZED')
        const user = session.user as JoiningUser
        if (!user.joinUnfinished) {
          throw new APIError('FORBIDDEN', {
            code: JOINING_FINISHED_CODE,
            message: JOINING_FINISHED_CODE,
          })
        }
        if (ctx.body.acceptedTerms !== true) {
          throw new APIError('BAD_REQUEST', {
            code: TERMS_NOT_ACCEPTED_CODE,
            message: TERMS_NOT_ACCEPTED_CODE,
          })
        }
        const payload = getPayload()
        const terms = await setTermsAcceptance(
          payload,
          currentTermsVersion,
          ctx.headers,
        )
        await ctx.context.internalAdapter.updateUser(user.id, {
          ...terms?.data,
          joinUnfinished: false,
        })
        await queueWelcomeMail(payload, {
          userId: user.id,
          via: await getJoinedProvider(payload, user.id),
        })
        return ctx.json({ status: true })
      },
    ),
  },
  hooks: {
    after: [
      {
        // The two routes that sign a browser in and send it on: a
        // provider's answer, and an emailed sign-in link.
        matcher: (ctx) =>
          ctx.path === '/callback/:id' || ctx.path === '/magic-link/verify',
        handler: createAuthMiddleware((ctx) => {
          // Only the redirect that follows a new session: the hop Apple's
          // posted answer takes first has none.
          const made = ctx.context.newSession
          const user = made?.user as JoiningUser | undefined
          if (!user?.joinUnfinished) return Promise.resolve()
          const returned = ctx.context.returned as
            | undefined
            | { headers?: Headers }
          const payload = getPayload()
          const next = getAppPath(
            returned?.headers?.get('location') ?? '',
            options.auth.baseUrl,
          )
          const locale =
            (next ? getPathLocale(payload, next) : undefined) ??
            resolveEmailLocale(payload, { preferred: user.preferredLocale })
          throw ctx.redirect(buildFinishJoiningPath(locale, next))
        }),
      },
    ],
    before: [
      {
        // A sign-up with a password for the address an unfinished account
        // holds replaces it: that account accepted nothing and holds
        // nothing, and the address stays unconfirmed until its owner
        // opens the mail. The bot check has run by now, on the request.
        matcher: (ctx) => ctx.path === '/sign-up/email',
        handler: createAuthMiddleware(async (ctx) => {
          const { acceptedTerms, email } = (ctx.body ?? {}) as SignUpBody
          if (acceptedTerms !== true || typeof email !== 'string') return
          const payload = getPayload()
          const held = await getEmailOwner({ address: email, payload })
          if (held) await deleteUnfinishedAccount(payload, held.owner.id)
        }),
      },
      {
        // An app's connect with the provider's ID token: the library
        // refuses an identity another account holds without asking
        // `validateUserInfo`, so the unfinished account that holds it is
        // deleted first. The token is checked here as the library checks
        // it next.
        matcher: (ctx) =>
          ctx.path === '/link-social' &&
          Boolean((ctx.body as LinkBody | undefined)?.idToken),
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx)
          const member = session?.user as JoiningUser | undefined
          if (!member || member.joinUnfinished) return
          const { idToken, provider: providerId } = ctx.body as LinkBody
          const provider = ctx.context.socialProviders.find(
            ({ id }) => id === providerId,
          )
          if (!provider || !idToken?.token) return
          const { nonce, token } = idToken
          if (!(await verifyProviderIdToken(provider, token, nonce, ctx))) {
            return
          }
          const tokens = { idToken: token }
          const identity = provider.getUserInfoFromIdToken
            ? await provider.getUserInfoFromIdToken(token)
            : await provider.getUserInfo(tokens)
          if (!identity) return
          const accountId = await provider.accountSubject({
            profile: identity.data,
            tokens,
          })
          const payload = getPayload()
          const { docs } = await payload.find({
            collection: 'accounts',
            depth: 0,
            limit: 1,
            overrideAccess: true,
            select: { user: true },
            where: {
              and: [
                { accountId: { equals: String(accountId) } },
                { providerId: { equals: provider.id } },
              ],
            },
          })
          const holder = docs[0]?.user as
            | null
            | number
            | string
            | undefined
            | { id: number | string }
          if (holder === undefined || holder === null) return
          const holderId = typeof holder === 'object' ? holder.id : holder
          if (String(holderId) === String(member.id)) return
          await deleteUnfinishedAccount(payload, holderId)
        }),
      },
      {
        // An endpoint with no path is called by the server alone.
        matcher: (ctx) =>
          Boolean(ctx.path) && !OPEN_TO_UNFINISHED.has(ctx.path ?? ''),
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx)
          if (!(session?.user as JoiningUser | undefined)?.joinUnfinished) {
            return
          }
          throw new APIError('FORBIDDEN', JOINING_UNFINISHED)
        }),
      },
    ],
  },
})
