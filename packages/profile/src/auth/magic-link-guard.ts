import { createAuthMiddleware } from 'better-auth/api'

import type { BasePayload } from 'payload'

import { HELD_ADDRESS_DOORS, tellHeldAddress } from './closed-account-notice'

/**
 * `/sign-in/magic-link` mails no address that belongs to nobody. Better
 * Auth's route mails any `email` and only checks `disableSignUp` at verify;
 * this answers an unknown address with the route's own `{ status: true }`
 * and sends nothing, as `/email-otp/send-verification-otp` does, so the
 * answer never says whether an address has an account.
 */
export const refuseMagicLinkForUnknownAddress = (
  getPayload: () => BasePayload,
) =>
  createAuthMiddleware(async (ctx) => {
    const email =
      typeof ctx.body?.email === 'string'
        ? ctx.body.email.trim().toLowerCase()
        : ''

    // An address a closed or another account holds is told by mail why. Here,
    // since a plugin's hook would run after the refusal below; in the
    // background where the site runs one, as Better Auth sends its own mail.
    if (email && HELD_ADDRESS_DOORS.has(ctx.path ?? '')) {
      await ctx.context.runInBackgroundOrAwait(
        tellHeldAddress(getPayload(), email),
      )
    }

    if (ctx.path !== '/sign-in/magic-link') return

    // A malformed request falls through to the route's own validation; a 400
    // there says nothing about any account.
    if (!email) return

    const existing = await ctx.context.internalAdapter.findUserByEmail(email)

    if (existing?.user) return

    return ctx.json({ status: true })
  })
