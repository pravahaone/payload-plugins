import type { Endpoint } from 'payload'

import {
  confirmationExpiry,
  createToken,
  hashToken,
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { requesterOf, sendAddEmailLink } from '../../account/email-add-link'
import { findClaimOwner } from '../../account/email-claim'
import { stepUp } from '../../account/step-up'

/** How soon an account may ask for another link, as a phone code. */
const LINK_COOLDOWN_MS = 60 * 1000

/**
 * The `POST /api/users/request-add-email` endpoint, which starts adding a new
 * secondary email address. A confirmed address can sign in by emailed link, so
 * asking takes a recent sign-in (`stepUp`); no password is asked for.
 *
 * Distinct from `requestEmailChangeEndpoint`, which changes the primary address
 * outright. This endpoint only ever produces a non-primary `users.emails` row
 * once the link is confirmed (`confirmAddEmailEndpoint`); promoting it later
 * (`promoteEmailEndpoint`) takes its own step-up. Nothing here touches
 * `users.email` or signs anyone out, so the account's sign-in identity cannot
 * change as a side effect.
 *
 * The response is generic on purpose, to prevent enumeration: identical
 * whether the address was free (a link was sent) or already claimed by
 * someone else (nothing was sent). The one exception is when the caller
 * already owns the address, which reveals nothing about anyone else.
 */
export const requestAddEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/request-add-email',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ newEmail?: unknown }>(req)

    const newEmail =
      typeof body.newEmail === 'string'
        ? body.newEmail.trim().toLowerCase()
        : ''

    if (!newEmail?.includes('@')) {
      return refusalResponse(
        400,
        'profile.refusals.emailNeeded',
        'Enter the email address to add.',
      )
    }

    const refused = await stepUp(req)
    if (refused) return refused

    // At most one link a minute per account, whatever the address.
    const waitKey = `profile:add-email:${user.id}`
    const last = await payload.kv.get<{ at: number }>(waitKey)
    const sinceLast = last ? Date.now() - last.at : Infinity

    if (sinceLast < LINK_COOLDOWN_MS) {
      return refusalResponse(
        429,
        'profile.refusals.linkSentRecently',
        'A link was sent a moment ago. Wait a minute before asking for another.',
        { extra: { retryAfterMs: LINK_COOLDOWN_MS - sinceLast } },
      )
    }

    // The claim guard. `findClaimOwner` already accounts for a lapsed claim
    // on a trashed or erased profile.
    const ownerId = await findClaimOwner(newEmail, payload)

    // Already claimed by this same account. Saying so is not an enumeration
    // risk (it is a fact about the caller's own account page) and is more
    // useful than pretending to send a link that would do nothing.
    if (ownerId !== undefined && String(ownerId) === String(user.id)) {
      return refusalResponse(
        400,
        'profile.refusals.emailAlreadyYours',
        'That address is already on your account.',
      )
    }

    // The wait starts alike for a free address and another account's, so it
    // says nothing about anyone else.
    await payload.kv.set(waitKey, { at: Date.now() })

    // Claimed by someone else: deliberately identical to the real-send
    // response below.
    if (ownerId !== undefined) return Response.json({ ok: true })

    const token = createToken()

    try {
      // One pending row per (owner, address) pair: a repeat request for the
      // same unconfirmed address reissues the token and resends the link
      // rather than accumulating duplicate rows.
      const pendingRow = (
        await payload.find({
          collection: 'pending-email-links',
          where: { address: { equals: newEmail }, owner: { equals: user.id } },
          depth: 0,
          limit: 1,
          pagination: false,
          overrideAccess: true,
          req,
        })
      ).docs[0]

      if (pendingRow) {
        await payload.update({
          collection: 'pending-email-links',
          id: pendingRow.id,
          data: {
            tokenExpiresAt: confirmationExpiry(),
            tokenHash: hashToken(token),
          },
          depth: 0,
          overrideAccess: true,
          req,
        })
      } else {
        await payload.create({
          collection: 'pending-email-links',
          data: {
            address: newEmail,
            owner: user.id,
            tokenExpiresAt: confirmationExpiry(),
            tokenHash: hashToken(token),
          },
          depth: 0,
          overrideAccess: true,
          req,
        })
      }

      await sendAddEmailLink({
        address: newEmail,
        payload,
        preferred: (user as { preferredLocale?: unknown }).preferredLocale,
        requester: requesterOf(user),
        token,
      })
    } catch (error) {
      // Logged, never surfaced: a 500 here would distinguish "this address
      // broke something" from "this address is fine", the oracle the generic
      // response exists to avoid.
      payload.logger.error({
        err: error,
        msg: 'request-add-email: failed to issue or send the link',
        userId: user.id,
      })
    }

    return Response.json({ ok: true })
  },
}
