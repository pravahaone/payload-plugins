import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { passStepUp, stepUp } from '../../account/step-up'
import { listEmailRows } from '../../account/user-emails'

/**
 * The `POST /api/users/promote-email` endpoint, which makes one of the
 * caller's own verified addresses their new primary (sign-in) address.
 *
 * Every address in `users.emails` is verified, so promoting one only moves
 * which of the caller's own rows `users.email` points at; it is never a new
 * verification.
 *
 * It changes the sign-in identity, so it takes the step-up
 * `requestEmailChangeEndpoint` takes (`stepUp`): the password where the
 * account has one, else a recent sign-in. The outgoing primary gets its
 * revert link from `mirrorPrimaryEmail`, as an email change's does.
 *
 * One write of `users.email`, from which `mirrorPrimaryEmail` moves the
 * `isPrimary` flags in the same update, so the pair can never disagree.
 * Idempotent (the early return below), so a retry is harmless.
 */
export const promoteEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/promote-email',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ address?: unknown; password?: unknown }>(
      req,
    )

    const address =
      typeof body.address === 'string' ? normalizeEmail(body.address) : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!address) {
      // server-string: a request no page sends
      return Response.json({ message: 'Missing address.' }, { status: 400 })
    }

    const refused = await stepUp(req, { password })
    if (refused) return refused
    await passStepUp(payload, user.id)

    const rows = await listEmailRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.address === address)

    if (!row) {
      // Either not on file at all, or on file for someone else. Both look
      // identical from here, and this endpoint must not confirm which to a
      // caller probing addresses that are not theirs.
      return refusalResponse(
        404,
        'profile.refusals.notYourEmail',
        'That address is not on your account.',
      )
    }

    if (row.isPrimary) {
      // Idempotent rather than an error: a repeated "make primary" click on
      // what is already primary is an ordinary double-submit.
      return Response.json({ ok: true, alreadyPrimary: true })
    }

    // The rows are left to `mirrorPrimaryEmail`: it sees the old primary
    // demoted only when this write does not move the flags itself.
    await payload.update({
      collection: 'users',
      id: user.id,
      // Verified by construction, stated rather than left to the old value.
      data: { email: address, emailVerified: true },
      depth: 0,
      overrideAccess: true,
      req,
    })

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail: 'Primary email address changed by the account holder.',
          event: 'email-changed',
          user: user.id,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'promote-email: failed writing the journal entry',
        userId: user.id,
      })
    }

    return Response.json({ ok: true })
  },
}
