import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { findClaimOwner } from '../../account/email-claim'
import { passStepUp, stepUp } from '../../account/step-up'
import { authOf } from '../../auth/instance'

/**
 * The `POST /api/users/request-email-change` endpoint, the only way to make a
 * new address primary (a verified secondary is promoted by
 * `promoteEmailEndpoint`). Before Better Auth's `/change-email` it asks the
 * step-up (`stepUp`: the password, five wrong ones locking it for 15 minutes,
 * else a recent sign-in), since the old mailbox may be lost, and checks the
 * address against `users.emails`: Better Auth's guard reads primaries alone,
 * and its `/verify-email` swaps without `validateUserInfo`, so an address held
 * as another's secondary would pass. Then `auth.api.changeEmail()` mails the
 * new address alone. The answer is the same whether the address was free, so it
 * never says which addresses are registered.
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
      typeof body.newEmail === 'string' ? normalizeEmail(body.newEmail) : ''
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
