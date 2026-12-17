import type { BetterAuthPlugin } from 'better-auth'
import { createAuthEndpoint } from 'better-auth/api'
import * as z from 'zod'

import type { BasePayload } from 'payload'

import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'
import {
  createToken,
  getDefaultLocale,
  hashToken,
} from '@pravahaone/shared/payload'

import { resolveEmailLocale } from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'
import { getProfileOptions } from '../options'
import { sendAuthMessage } from './auth-mail'
import { getPendingSignInUser } from './second-step'
import {
  forgetTrustedBrowsers,
  sendAuthEmailToEveryAddress,
} from './two-factor-changes'

/** How long a started reset waits before it removes the lost method. */
const TWO_FACTOR_RESET_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

/** The page the mailed links open, after the reader's locale. */
const PAGE = 'auth/two-factor-reset'

/** Returns the page a mailed reset link opens: one button that posts it. */
const pageLink = (
  payload: BasePayload,
  locale: string,
  token: string,
  cancel = false,
) =>
  `${getSiteOrigin(payload)}/${locale}/${PAGE}?token=${encodeURIComponent(token)}${cancel ? '&cancel=1' : ''}`

/** Where the page that words each outcome lands the reader. */
const OUTCOMES = {
  cancelled: 'TWO_FACTOR_RESET_CANCELLED',
  done: 'TWO_FACTOR_RESET_DONE',
  invalid: 'TWO_FACTOR_RESET_INVALID',
  signIn: 'TWO_FACTOR_RESET_SIGN_IN',
  started: 'TWO_FACTOR_RESET_STARTED',
  waiting: 'TWO_FACTOR_RESET_WAITING',
} as const

type ResetState = {
  id: number | string
  twoFactorResetAt?: null | string
}

const clearReset = (payload: BasePayload, userId: number | string) =>
  payload.db.updateOne({
    collection: 'users',
    data: { twoFactorResetAt: null, twoFactorResetTokenHash: null },
    returning: false,
    where: { id: { equals: userId } },
  })

/** The routes by which a sign-in passes its second step. */
const SECOND_STEP_PASSED = new Set([
  '/two-factor/verify-totp',
  '/two-factor/verify-otp',
  '/two-factor/verify-backup-code',
  '/passkey/verify-authentication',
])

/**
 * Cancels a pending reset when the account signs in through its second
 * step: whoever did still has it. Run from `session.create.before`.
 */
export const cancelResetOnSignIn = async (
  session: unknown,
  path: string | undefined,
  payload: BasePayload,
): Promise<void> => {
  const userId = (session as { userId?: unknown })?.userId
  if (!path || !SECOND_STEP_PASSED.has(path)) return
  if (typeof userId !== 'string' && typeof userId !== 'number') return
  const user = (await payload.db.findOne({
    collection: 'users',
    select: { twoFactorResetTokenHash: true },
    where: { id: { equals: userId } },
  })) as null | { twoFactorResetTokenHash?: null | string }
  if (user?.twoFactorResetTokenHash) await clearReset(payload, userId)
}

/**
 * Returns what a reset link would do, for its page to say before anyone
 * presses: the route the press posts to, the length of the wait, and whether
 * the wait has started. Nothing for a token no account holds, so a made-up
 * token learns nothing. It only reads.
 */
export const describeTwoFactorReset = async (
  payload: BasePayload,
  token: string,
): Promise<undefined | { action: string; days: number; started: boolean }> => {
  const found = (await payload.db.findOne({
    collection: 'users',
    select: { twoFactorResetAt: true },
    where: { twoFactorResetTokenHash: { equals: hashToken(token) } },
  })) as null | ResetState
  if (!found) return undefined
  return {
    // Where the adapter mounts Better Auth's router.
    action: `${payload.config.serverURL}${payload.config.routes.api}/auth/two-factor/reset`,
    days: TWO_FACTOR_RESET_DAYS,
    started: Boolean(found.twoFactorResetAt),
  }
}

/**
 * Returns the self-service reset for a member who lost their authenticator app
 * and has no backup code: `POST /two-factor/reset` from the second-step page,
 * midway through a password sign-in, emails a link to the primary address. The
 * link opens a page whose button posts the token back here, which starts a wait
 * of `TWO_FACTOR_RESET_DAYS`, of which every verified address is told, with a
 * link to cancel that works the same way. Once the wait has passed, the same
 * press after a fresh password sign-in removes the app: where `twoFactor.mode`
 * is `'mandatory'` the account falls back to the emailed code, else two-step is
 * off. Each outcome lands on the sign-in error page, which words it.
 *
 * Only a POST acts: email gateways fetch every link in a message before the
 * reader sees it, so a GET only redirects to the page.
 */
export const twoFactorResetPlugin = (
  getPayload: () => BasePayload,
): BetterAuthPlugin => ({
  id: 'pravaha-two-factor-reset',
  $ERROR_CODES: Object.fromEntries(
    Object.values(OUTCOMES).map((code) => [code, { code, message: code }]),
  ),
  endpoints: {
    twoFactorReset: createAuthEndpoint(
      '/two-factor/reset',
      {
        method: ['POST', 'GET'],
        body: z
          .object({
            cancel: z.string().optional(),
            token: z.string().optional(),
          })
          .optional(),
        query: z
          .object({
            cancel: z.string().optional(),
            token: z.string().optional(),
          })
          .optional(),
        // The page posts a plain form, so it works before any script loads.
        metadata: {
          allowedMediaTypes: [
            'application/x-www-form-urlencoded',
            'application/json',
          ],
        },
      },
      async (ctx) => {
        const payload = getPayload()

        if (ctx.method === 'GET') {
          throw ctx.redirect(
            pageLink(
              payload,
              getDefaultLocale(payload),
              ctx.query?.token ?? '',
              Boolean(ctx.query?.cancel),
            ),
          )
        }

        const token = ctx.body?.token

        if (!token) {
          const userId = await getPendingSignInUser(ctx)
          const user = userId
            ? await ctx.context.internalAdapter.findUserById(userId)
            : null
          // The same answer with no sign-in pending, so it tells nothing.
          if (!user) return ctx.json({ status: true })
          const fresh = createToken()
          await payload.db.updateOne({
            collection: 'users',
            data: {
              twoFactorResetAt: null,
              twoFactorResetTokenHash: hashToken(fresh),
            },
            returning: false,
            where: { id: { equals: user.id } },
          })
          const locale = resolveEmailLocale(payload, {
            preferred: (user as { preferredLocale?: null | string })
              .preferredLocale,
          })
          await sendAuthMessage(payload, {
            email: user.email,
            kind: 'twoFactorResetLink',
            locale,
            url: pageLink(payload, locale, fresh),
            values: { days: String(TWO_FACTOR_RESET_DAYS) },
          })
          return ctx.json({ status: true })
        }

        const errorPage =
          ctx.context.options.onAPIError?.errorURL ?? '/auth/error'
        const land = (code: string) =>
          ctx.redirect(`${errorPage}?error=${code}`)

        const found = (await payload.db.findOne({
          collection: 'users',
          select: { twoFactorResetAt: true },
          where: { twoFactorResetTokenHash: { equals: hashToken(token) } },
        })) as null | ResetState
        if (!found) throw land(OUTCOMES.invalid)

        if (ctx.body?.cancel) {
          await clearReset(payload, found.id)
          throw land(OUTCOMES.cancelled)
        }

        if (!found.twoFactorResetAt) {
          const startedAt = new Date()
          await payload.db.updateOne({
            collection: 'users',
            data: { twoFactorResetAt: startedAt.toISOString() },
            returning: false,
            where: { id: { equals: found.id } },
          })
          await sendAuthEmailToEveryAddress(
            payload,
            found.id,
            'twoFactorResetStarted',
            {
              path: `/${PAGE}?token=${encodeURIComponent(token)}&cancel=1`,
              values: (locale, user) => ({
                date: formatDateTime(
                  new Date(
                    startedAt.getTime() + TWO_FACTOR_RESET_DAYS * DAY_MS,
                  ).toISOString(),
                  getFormattingLocale(locale, getSiteCountry(payload)),
                  getReaderTimezone(payload, user),
                  { dateStyle: 'long' },
                ),
              }),
            },
          )
          throw land(OUTCOMES.started)
        }

        const endsAt =
          new Date(found.twoFactorResetAt).getTime() +
          TWO_FACTOR_RESET_DAYS * DAY_MS
        if (Date.now() < endsAt) throw land(OUTCOMES.waiting)
        if ((await getPendingSignInUser(ctx)) !== String(found.id)) {
          throw land(OUTCOMES.signIn)
        }

        await payload.db.deleteMany({
          collection: 'twoFactors',
          where: { user: { equals: found.id } },
        })
        await payload.db.updateOne({
          collection: 'users',
          data: {
            twoFactorEnabled:
              getProfileOptions(payload).twoFactor.mode === 'mandatory',
            twoFactorResetAt: null,
            twoFactorResetTokenHash: null,
          },
          returning: false,
          where: { id: { equals: found.id } },
        })
        await forgetTrustedBrowsers(payload, found.id)
        await payload.create({
          collection: 'user-journal',
          data: {
            detail: `Authenticator app removed after a ${TWO_FACTOR_RESET_DAYS}-day reset.`,
            event: 'two-factor-reset',
            user: String(found.id),
          },
          depth: 0,
          overrideAccess: true,
        })
        throw land(OUTCOMES.done)
      },
    ),
  },
})
