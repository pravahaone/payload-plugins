import type { Endpoint } from 'payload'

import { readJsonBody, refusalResponse } from '@pravahaone/shared/payload'

import { findLiveAddEmailLink } from '../../account/email-add-link'
import { findClaimOwner } from '../../account/email-claim'
import { normalizeEmail, updateEmailRows } from '../../account/user-emails'
import { sendSignInAddedNotice } from '../../auth/sign-in-added-notice'

/**
 * The `POST /api/users/confirm-add-email` endpoint, which redeems the link
 * `requestAddEmailEndpoint` emails, adding the address as a verified,
 * non-primary row in `users.emails`.
 *
 * No session is required: holding the token is the proof. Whoever opens the
 * link may not be the account's owner, and confirming hands that account the
 * address and the earlier records made with it, so the page says who asked
 * and waits for a click. It is a POST, never a GET, so an email scanner
 * fetching the link cannot add the address.
 */
export const confirmAddEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/confirm-add-email',
  handler: async (req) => {
    const { payload } = req

    const invalid = () =>
      refusalResponse(
        400,
        'profile.refusals.linkInvalid',
        'That link is no longer valid.',
      )

    const body = await readJsonBody<{ token?: unknown }>(req)

    const token = typeof body.token === 'string' ? body.token : ''

    if (!token) return invalid()

    const link = await findLiveAddEmailLink(req, token)

    if (!link) return invalid()

    const { pending } = link
    const ownerId = link.owner.id

    // The claim guard runs again at redemption time, not only at request
    // time: the address could have been claimed by someone else (or by this
    // same owner, via a different path) in the interim.
    const claimedBy = await findClaimOwner(pending.address, payload)

    // Cleanup happens on every exit from here on.
    const deletePending = () =>
      payload
        .delete({
          collection: 'pending-email-links',
          id: pending.id,
          overrideAccess: true,
          req,
        })
        .catch((error: unknown) => {
          payload.logger.error({
            err: error,
            msg: 'confirm-add-email: failed to delete the redeemed pending row',
            pendingId: pending.id,
          })
        })

    if (claimedBy !== undefined && String(claimedBy) !== String(ownerId)) {
      // Claimed by someone else in the meantime - the link no longer names a
      // request this owner can complete. The pending row is stale either way.
      await deletePending()
      return invalid()
    }

    if (claimedBy !== undefined) {
      // Idempotent: already added (a double click, or added by another means
      // in the meantime). Still worth clearing the now-pointless pending row.
      await deletePending()
      return Response.json({ alreadyAdded: true, ok: true })
    }

    const address = normalizeEmail(pending.address)

    await updateEmailRows({
      mutate: (rows) =>
        rows.some((row) => row.address === address)
          ? rows
          : [...rows, { address, isPrimary: false }],
      payload,
      req,
      userId: ownerId,
    })

    await deletePending()

    // The primary hears of an address added to its account.
    await sendSignInAddedNotice(
      payload,
      { added: { address, kind: 'address' }, userId: ownerId },
      req,
    )

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail: `Added ${pending.address} as a secondary, verified email address.`,
          event: 'email-added',
          user: ownerId,
          // Unattributed: whoever held the mailed link acted, and a session
          // in this browser says nothing about who that was. Sent, since
          // Payload otherwise stamps whichever account is signed in.
          createdBy: null,
          updatedBy: null,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'confirm-add-email: failed writing the journal entry',
        userId: ownerId,
      })
    }

    return Response.json({ ok: true })
  },
}
