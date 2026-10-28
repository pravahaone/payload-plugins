import type { Endpoint } from 'payload'

import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { findClaimOwner } from '../../account/email-claim'
import { passStepUp, stepUp } from '../../account/step-up'
import { authOf } from '../../auth/instance'

/**
 * `POST /api/users/request-email-change`: the only sanctioned way to change
 * the primary email address to a new address the caller does not already
 * hold. (A verified secondary address is promoted with
 * `promoteEmailEndpoint` instead; it needs no new verification.)
 *
 * Wraps two things Better Auth's own `/change-email` does not do, then
 * delegates to it for the part it does correctly:
 *
 *   1. Step-up (`stepUp`). This is the real control, because the old mailbox
 *      may be unreachable and cannot be relied on: the password where the
 *      account has one, five wrong ones locking it for 15 minutes, else a
 *      recent sign-in.
 *
 *   2. The `users.emails` claim precheck Better Auth cannot do. Its own
 *      duplicate-email guard only calls `findUserByEmail`, which looks at
 *      `users.email` (primaries) and knows nothing of secondary or linked
 *      addresses. Without this precheck, changing to an address someone else
 *      holds as a secondary would bypass the claim guards entirely, because
 *      Better Auth's `/verify-email` completes the swap itself, loading the
 *      account by the token's `userId` and updating it by id, never through
 *      `options.user.validateUserInfo` (which only fires for create-user,
 *      link-account and sign-in).
 *
 * Once both pass, `auth.api.changeEmail()` is called in-process so Better
 * Auth's `sendVerificationEmail` sends a link to the new address only, as
 * `user.changeEmail` in `better-auth.config.ts` is set to confirm there alone.
 *
 * The success response is generic on purpose, identical whether the address
 * was free (a link was sent) or already claimed by someone else (nothing was
 * sent). A distinguishable response would let this endpoint test which
 * addresses are registered to somebody.
 */
export const requestEmailChangeEndpoint: Endpoint = {
  method: 'post',
  path: '/request-email-change',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ newEmail?: unknown; password?: unknown }>(
      req,
    )

    const newEmail =
      typeof body.newEmail === 'string'
        ? body.newEmail.trim().toLowerCase()
        : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!newEmail) {
      return refusalResponse(
        400,
        'profile.refusals.newEmailNeeded',
        'Enter the new email address.',
      )
    }

    if (typeof user.email === 'string' && user.email === newEmail) {
      return refusalResponse(
        400,
        'profile.refusals.emailAlreadyPrimary',
        'That is already your email address.',
      )
    }

    const refused = await stepUp(req, { password })
    if (refused) return refused
    await passStepUp(payload, user.id)

    // The claim guard. `findClaimOwner` already accounts for a lapsed claim
    // on a trashed or erased profile.
    const ownerId = await findClaimOwner(newEmail, payload)

    if (ownerId !== undefined && String(ownerId) !== String(user.id)) {
      // Deliberately identical to the real-send response below.
      return Response.json({ ok: true })
    }

    try {
      await authOf(payload).api.changeEmail({
        body: { newEmail },
        headers: req.headers,
      })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'request-email-change: changeEmail call failed',
      )

      return refusalResponse(
        500,
        'profile.refusals.emailChangeNotStarted',
        'Could not start the email change. Try again.',
      )
    }

    return Response.json({ ok: true })
  },
}
