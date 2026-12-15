import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import {
  getConfirmationExpiry,
  createToken,
  hashToken,
  readJsonBody,
  createRefusalError,
  requireUser,
} from '@pravahaone/shared/payload'

import { runTaskAfterResponseWithRequest } from '../../account/after-answer'
import {
  getMaskedRequester,
  sendAddEmailLink,
} from '../../account/email-add-link'
import { getClaimOwner } from '../../account/email-claim'
import { attachRefusalData } from '../../account/refusals'
import { stepUp } from '../../account/step-up'
import { takeTurn } from '../../account/take-turn'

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
 * Nothing the caller sees says whether another account holds the address: the
 * answer, and the `pending-email-links` row it leaves, with the same fields and
 * expiry, are the same either way. Only a free address is mailed its link; a
 * held one's row stores the hash of a token that is never sent, so no link
 * confirms it. The one exception is when the caller already owns the address,
 * which reveals nothing about anyone else. The row is written and the link
 * emailed after the answer, where the app sends email after the response, so
 * its timing says nothing either.
 */
export const requestAddEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/request-add-email',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<{ newEmail?: unknown }>(req)

    const newEmail =
      typeof body.newEmail === 'string' ? normalizeEmail(body.newEmail) : ''

    if (!newEmail?.includes('@')) {
      throw createRefusalError(
        400,
        'profile.refusals.emailNeeded',
        'Enter the email address to add.',
      )
    }

    await stepUp(req)

    // The claim guard. `getClaimOwner` already accounts for a lapsed claim
    // on a trashed or erased profile.
    const ownerId = await getClaimOwner(newEmail, payload)

    // At most one link a minute per account, whatever the address. The wait
    // starts alike for a free address and another account's, so it says
    // nothing about anyone else.
    const waitLeft = await takeTurn(req, {
      account: user.id,
      // Already claimed by this same account. Saying so is not an
      // enumeration risk (it is a fact about the caller's own account page)
      // and is more useful than pretending to send a link that would do
      // nothing.
      check: () => {
        if (ownerId !== undefined && String(ownerId) === String(user.id)) {
          throw createRefusalError(
            400,
            'profile.refusals.emailAlreadyYours',
            'That address is already on your account.',
          )
        }
      },
      everyMs: LINK_COOLDOWN_MS,
      key: `profile:add-email:${user.id}`,
    })

    if (waitLeft > 0) {
      throw attachRefusalData(
        createRefusalError(
          429,
          'profile.refusals.linkSentRecently',
          'A link was sent a moment ago. Wait a minute before asking for another.',
        ),
        { retryAfterMs: waitLeft },
      )
    }

    // Everything that depends on the address happens after the answer.
    await runTaskAfterResponseWithRequest(
      req,
      async (later) => {
        const token = createToken()

        try {
          // One pending row per (owner, address) pair: a repeat request for
          // the same unconfirmed address reissues the token and resends the
          // link rather than accumulating duplicate rows.
          const pendingRow = await payload.findOne({
            collection: 'pending-email-links',
            where: {
              address: { equals: newEmail },
              owner: { equals: user.id },
            },
            depth: 0,
            overrideAccess: true,
            req: later,
          })

          if (pendingRow) {
            await payload.update({
              collection: 'pending-email-links',
              id: pendingRow.id,
              data: {
                tokenExpiresAt: getConfirmationExpiry(),
                tokenHash: hashToken(token),
              },
              depth: 0,
              overrideAccess: true,
              req: later,
            })
          } else {
            await payload.create({
              collection: 'pending-email-links',
              data: {
                address: newEmail,
                owner: user.id,
                tokenExpiresAt: getConfirmationExpiry(),
                tokenHash: hashToken(token),
              },
              depth: 0,
              overrideAccess: true,
              req: later,
            })
          }

          // Another account's address gets the same row and no mail: its
          // token is dropped here, so nothing can ever redeem the row.
          if (ownerId !== undefined) return

          await sendAddEmailLink({
            address: newEmail,
            payload,
            preferred: (user as { preferredLocale?: unknown }).preferredLocale,
            requester: getMaskedRequester(user),
            token,
          })
        } catch (error) {
          // Logged, never surfaced: the answer is the same for every address.
          payload.logger.error({
            err: error,
            msg: 'request-add-email: failed to issue or send the link',
            userId: user.id,
          })
        }
      },
      'request-add-email: failed to issue or send the link',
    )

    return Response.json({ ok: true })
  },
}
