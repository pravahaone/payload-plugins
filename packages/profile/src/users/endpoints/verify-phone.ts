import type { Endpoint } from 'payload'

import {
  readJsonBody,
  createRefusalError,
  requireUser,
} from '@pravahaone/shared/payload'

import {
  getPhoneOwner,
  listPhoneRows,
  normalizePhoneNumber,
  updatePhoneRows,
} from '../../account/phones'
import { getAuth } from '../../auth/instance'

/**
 * The `POST /api/users/verify-phone` endpoint, which consumes the one-time
 * code `requestPhoneVerificationEndpoint` sent, `{ number, code }`, and marks
 * the row verified.
 *
 * `auth.api.consumePhoneNumberOTP` is the plugin's "verify and consume without
 * touching a user or creating a session" method: the primitive, none of the
 * sign-in. It throws an `APIError` for a wrong code, an expired one, or one
 * that has hit `allowedAttempts`; all three collapse to one 400 here,
 * deliberately, because distinguishing them would tell a guesser how many tries
 * remain.
 *
 * The write goes through `updatePhoneRows`, whose context flag is what lets
 * `verified` past `setPhoneVerification` and the field-level access rule. If
 * the profile has no verified primary yet, this number becomes it (the first
 * verified number is primary, as the first verified email is) and
 * `syncPrimaryPhone` puts it on `users.phoneNumber` in the same write.
 *
 * A number is unique only once verified: one another account has verified is
 * refused here, after the code has proven the phone is in hand. An unverified
 * copy on another account stays as typed and can never be verified there while
 * this one holds it.
 */
export const verifyPhoneEndpoint: Endpoint = {
  method: 'post',
  path: '/verify-phone',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<{ code?: unknown; number?: unknown }>(req)

    const number =
      typeof body.number === 'string'
        ? normalizePhoneNumber(body.number, payload)
        : undefined
    const code = typeof body.code === 'string' ? body.code.trim() : ''

    if (!number || !code) {
      throw createRefusalError(
        400,
        'profile.refusals.numberAndCodeNeeded',
        'Enter the number and the code you received.',
      )
    }

    const rows = await listPhoneRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.number === number)

    if (!row) {
      throw createRefusalError(
        404,
        'profile.refusals.notYourNumber',
        'That number is not on your account.',
      )
    }

    if (row.verified) {
      return Response.json({ ok: true, alreadyVerified: true })
    }

    const auth = getAuth(payload)

    try {
      await auth.api.consumePhoneNumberOTP({
        body: { code, phoneNumber: number },
      })
    } catch {
      throw createRefusalError(
        400,
        'profile.refusals.codeInvalidOrExpired',
        'That code is not valid or has expired.',
      )
    }

    const holder = await getPhoneOwner({ number, payload, req })
    if (holder?.row.verified && String(holder.owner.id) !== String(user.id)) {
      throw createRefusalError(
        409,
        'profile.refusals.phoneVerifiedElsewhere',
        'That number is already verified on another account. If it is yours, contact us.',
      )
    }

    // Decided on the list as it stands once the row is taken: another
    // number verified meanwhile may already be the primary one.
    let hasVerifiedPrimary = false
    await updatePhoneRows({
      mutate: (current) => {
        hasVerifiedPrimary = current.some(
          (candidate) => candidate.isPrimary && candidate.verified,
        )
        return current.map((candidate) =>
          candidate.number === number
            ? {
                ...candidate,
                verified: true,
                verifiedAt: new Date().toISOString(),
                verificationRequestedAt: null,
                isPrimary: hasVerifiedPrimary
                  ? Boolean(candidate.isPrimary)
                  : true,
              }
            : candidate,
        )
      },
      payload,
      req,
      userId: user.id,
    })

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail: hasVerifiedPrimary
            ? 'A phone number was verified by one-time code.'
            : 'A phone number was verified by one-time code and became the primary number.',
          event: 'phone-verified',
          user: user.id,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'verify-phone: failed writing the journal entry',
      )
    }

    return Response.json({ ok: true, becamePrimary: !hasVerifiedPrimary })
  },
}
