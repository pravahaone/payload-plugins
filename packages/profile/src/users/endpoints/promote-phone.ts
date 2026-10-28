import type { Endpoint } from 'payload'

import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import {
  listPhoneRows,
  normalizePhoneNumber,
  updatePhoneRows,
} from '../../account/phones'
import { stepUp } from '../../account/step-up'

/**
 * `POST /api/users/promote-phone` `{ number }`: makes one of the caller's
 * own verified numbers the primary, and `mirrorPrimaryPhone` moves
 * `users.phoneNumber` in the same write. Only a verified number can be
 * primary; this refuses any other by name before validation
 * would, and gives the account page one verb with a journal entry.
 */
export const promotePhoneEndpoint: Endpoint = {
  method: 'post',
  path: '/promote-phone',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ number?: unknown }>(req)

    const number =
      typeof body.number === 'string'
        ? normalizePhoneNumber(body.number, payload)
        : undefined

    if (!number) {
      return refusalResponse(
        400,
        'profile.refusals.invalidPhone',
        'That is not a valid phone number.',
      )
    }

    const rows = await listPhoneRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.number === number)

    if (!row) {
      return refusalResponse(
        404,
        'profile.refusals.notYourNumber',
        'That number is not on your account.',
      )
    }

    if (!row.verified) {
      return refusalResponse(
        400,
        'profile.refusals.verifyBeforePrimary',
        'Verify that number before making it primary.',
      )
    }

    if (row.isPrimary) {
      return Response.json({ ok: true, alreadyPrimary: true })
    }

    // The primary number is where second-factor codes by text go.
    const refused = await stepUp(req)
    if (refused) return refused

    await updatePhoneRows({
      mutate: (current) =>
        current.map((candidate) => ({
          ...candidate,
          isPrimary: candidate.number === number,
        })),
      payload,
      req,
      userId: user.id,
    })

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail: 'Primary phone number changed by the account holder.',
          event: 'phone-changed',
          user: user.id,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'promote-phone: failed writing the journal entry',
      )
    }

    return Response.json({ ok: true })
  },
}
