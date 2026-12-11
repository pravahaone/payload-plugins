import type { Endpoint } from 'payload'

import {
  hashToken,
  readJsonBody,
  refusalResponse,
} from '@pravahaone/shared/payload'

import { undoLinkLive } from '../../account/email-change-revert'

/**
 * The `POST /api/users/confirm-account-deletion` endpoint, which redeems the
 * link `requestAccountDeletionEndpoint` emails and closes the account.
 *
 * No session is required: holding the token is the proof, and the person
 * may open the link on another device or after their session ended. It is a
 * POST, never a GET, so an email scanner fetching the link cannot close the
 * account; the page asks for a click first.
 *
 * Closing sets `users.deletedAt` only. Credentials, sessions and passkeys
 * stay, unlike with `eraseEndpoint`, so staff can restore the account in the
 * admin panel. No session is revoked: the Better Auth adapter passes no
 * `trash` argument on its lookups, so a trashed row no longer validates one.
 */
export const confirmAccountDeletionEndpoint: Endpoint = {
  method: 'post',
  path: '/confirm-account-deletion',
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

    // `trash: true` is required: a repeat click after the account is already
    // closed must still find the row so the answer is idempotent.
    const found = await payload.find({
      collection: 'users',
      where: { deletionTokenHash: { equals: hashToken(token) } },
      depth: 0,
      limit: 1,
      pagination: false,
      trash: true,
      overrideAccess: true,
      // The token is hidden from every read; whether one is still held is
      // asked below.
      showHiddenFields: true,
      req,
    })

    const owner = found.docs[0]

    if (!owner) return invalid()

    // The link carries only the token, so an expired one is indistinguishable
    // from a valid one until looked up.
    const expiresAt = owner.deletionTokenExpiresAt
      ? new Date(owner.deletionTokenExpiresAt).getTime()
      : 0

    if (!expiresAt || expiresAt < Date.now()) return invalid()

    // A memorialized account has its own protections; this self-service flow
    // must never be the thing that closes one, even if a token was set just
    // before memorialization took effect.
    if (owner.memorializedAt) return invalid()

    // Idempotent rather than an error: the link may already have been used
    // (a second click, or a mail client that fetched it).
    if (owner.deletedAt) {
      if (owner.deletionTokenHash || owner.deletionTokenExpiresAt) {
        await payload.update({
          collection: 'users',
          id: owner.id,
          data: {
            deletionRequestedAt: null,
            deletionTokenHash: null,
            deletionTokenExpiresAt: null,
          },
          depth: 0,
          trash: true,
          overrideAccess: true,
          req,
        })
      }

      return Response.json({ alreadyClosed: true, ok: true })
    }

    // An undo link set since the closure was asked for holds it too.
    if (undoLinkLive(owner.emails ?? undefined)) {
      return refusalResponse(
        409,
        'profile.refusals.undoLinkHoldsClosing',
        'A link to undo a recent email address change is still live. The account can be closed once it expires.',
      )
    }

    const now = new Date().toISOString()

    await payload.update({
      collection: 'users',
      id: owner.id,
      data: {
        deletedAt: now,
        deletionRequestedAt: null,
        deletionTokenHash: null,
        deletionTokenExpiresAt: null,
      },
      depth: 0,
      trash: true,
      overrideAccess: true,
      req,
    })

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail:
            'Self-service closure confirmed via the emailed link. Account ' +
            'closed (soft delete): recoverable within the standard ' +
            'recovery window, credentials and history intact.',
          event: 'closed',
          user: owner.id,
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
        msg: 'confirm-account-deletion: failed writing the journal entry',
        userId: owner.id,
      })
    }

    payload.logger.info({
      msg: 'Account closed via self-service confirmation',
      userId: owner.id,
    })

    return Response.json({ ok: true })
  },
}
