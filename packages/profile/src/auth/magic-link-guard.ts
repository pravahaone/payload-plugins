import { APIError, createAuthMiddleware } from 'better-auth/api'

import type { BasePayload } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'

import { runTaskAfterResponse } from './auth-mail'
import {
  HELD_ADDRESS_ROUTES,
  sendHeldAddressNotice,
} from './closed-account-notice'
import {
  getPageLanguage,
  hasBotCheckToken,
  hasLinkTermsTick,
  isSignInMailRequest,
  sendNoAccountNotice,
} from './no-account-notice'

export const TERMS_NOT_ACCEPTED_CODE = 'TERMS_NOT_ACCEPTED'

/**
 * Returns Better Auth middleware that requires the terms checkbox on a
 * sign-up: an email sign-up over HTTP is refused without `acceptedTerms:
 * true`, before any lookup. A link to an unknown address is a sign-up too,
 * answered `{ status: true }` with no link sent unless it carries the
 * checkbox in its `metadata` (`hasLinkTermsTick`), so no answer says whether
 * an address has an account. An address
 * with no account is mailed that instead, where the request passed the
 * site's bot check (`sendNoAccountNotice`).
 */
export const assertTermsAccepted = (getPayload: () => BasePayload) =>
  createAuthMiddleware(async (ctx) => {
    const email =
      typeof ctx.body?.email === 'string' ? normalizeEmail(ctx.body.email) : ''

    // An address a closed or another account holds is emailed why, here,
    // before the refusal below. A failure is logged and the request answers
    // as it does for anyone, so it says nothing about who holds the address.
    if (email && HELD_ADDRESS_ROUTES.has(ctx.path ?? '')) {
      await ctx.context.runInBackgroundOrAwait(
        sendHeldAddressNotice(getPayload(), email).catch((error: unknown) => {
          getPayload().logger.error({
            err: error,
            msg: 'Failed to mail a held address',
          })
        }),
      )
    }

    // A sign-in link or code asked for an address no account holds, by a
    // request whose bot check was verified: the address is mailed that,
    // after the answer, which stays what it is for any address.
    if (
      email &&
      isSignInMailRequest(ctx.path, ctx.body) &&
      hasBotCheckToken(ctx.request)
    ) {
      const locale = getPageLanguage(ctx.request)
      await runTaskAfterResponse(getPayload(), () =>
        sendNoAccountNotice(getPayload(), { asked: 'signIn', email, locale }),
      )
    }

    const accepted = ctx.body?.acceptedTerms === true
    // The app's own `auth.api` calls are trusted, as `payload.create` is.
    if (ctx.path === '/sign-up/email' && ctx.request && !accepted) {
      throw new APIError('BAD_REQUEST', {
        code: TERMS_NOT_ACCEPTED_CODE,
        message: TERMS_NOT_ACCEPTED_CODE,
      })
    }

    if (ctx.path !== '/sign-in/magic-link') return

    if (!email) return

    const existing = await ctx.context.internalAdapter.findUserByEmail(email)

    if (existing?.user || hasLinkTermsTick(ctx.body)) return

    return ctx.json({ status: true })
  })
