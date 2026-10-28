import { createAuthMiddleware } from 'better-auth/api'

import type { BasePayload } from 'payload'

import { HELD_ADDRESS_DOORS, tellHeldAddress } from './closed-account-notice'

/**
 * `/sign-in/magic-link` must not email an address that belongs to nobody.
 *
 * Better Auth's magic-link send route stores a token and calls
 * `sendMagicLink` for whatever `email` is in the body; only
 * `/magic-link/verify`, after the mail has gone out, checks `disableSignUp`.
 * Contrast `/email-otp/send-verification-otp`, which with
 * `disableSignUp: true` does `findUserByEmail` first and returns a plain
 * `{ success: true }` for an unknown address without sending. This hook gives
 * magic link the same behavior: an enumeration-safe no-op that looks exactly
 * like the real send.
 *
 * It must answer what the real route answers, and nothing more. The route
 * returns `{ status: true }`; so does this. A different status code, a
 * different body, or an error would turn a spam vector into an oracle for
 * "does this address have an account", which is the worse of the two. A
 * before hook returning anything but `{ context }` short-circuits the
 * endpoint and becomes the response.
 *
 * The exposure without this is sender reputation and nuisance (the link was
 * always useless to a non-member, since verify refuses), bounded by the
 * per-IP rate limit on the path; it is not an account risk.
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
