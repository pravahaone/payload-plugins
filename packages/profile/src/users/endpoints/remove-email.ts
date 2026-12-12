import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { stepUp } from '../../account/step-up'
import { listEmailRows, updateEmailRows } from '../../account/user-emails'
import { authOf } from '../../auth/instance'

// Brand names, the same in every language.
const PROVIDER_NAMES: Record<string, string> = {
  apple: 'Apple',
  google: 'Google',
}

/**
 * The `POST /api/users/remove-email` endpoint, which drops one of the caller's
 * own addresses other than the primary from `users.emails`, freeing it. The
 * primary is promoted away first. The provider link the address came through
 * goes with it, since the provider would otherwise still open the account,
 * unless that link is the account's only one by Better Auth's own count, when
 * the address stays.
 */
export const removeEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/remove-email',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ address?: unknown }>(req)

    const address =
      typeof body.address === 'string' ? normalizeEmail(body.address) : ''

    if (!address) {
      // server-string: a request no page sends
      return Response.json({ message: 'Missing address.' }, { status: 400 })
    }

    const rows = await listEmailRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.address === address)

    if (!row) {
      return refusalResponse(
        404,
        'profile.refusals.notYourEmail',
        'That address is not on your account.',
      )
    }

    if (row.isPrimary) {
      return refusalResponse(
        400,
        'profile.refusals.primaryEmailStays',
        'That is your primary address - make a different address primary before removing it.',
      )
    }

    // The undo link mailed to this address lives on its row.
    if (
      row.revertTokenExpiresAt &&
      new Date(row.revertTokenExpiresAt).getTime() >= Date.now()
    ) {
      return refusalResponse(
        400,
        'profile.refusals.undoLinkEmailStays',
        'A link to undo a recent email change was sent to that address - it stays on the account until that link expires.',
      )
    }

    // The provider link the row names, where it still stands.
    const { internalAdapter } = await authOf(payload).$context
    const accounts = row.linkedAccountId
      ? await internalAdapter.findAccounts(String(user.id))
      : []
    const link = accounts.find((account) => account.id === row.linkedAccountId)
    const provider =
      link && (PROVIDER_NAMES[link.providerId] ?? link.providerId)

    // Better Auth's own test of a last connection (`unlinkAccount`).
    if (provider && accounts.length === 1) {
      return refusalResponse(
        400,
        'profile.refusals.onlySignInUsesEmail',
        `${provider} sign-in uses this address, and it is your only way to sign in besides an emailed link. Add a password first, then remove this address.`,
        { values: { provider } },
      )
    }

    // An address is a way in, and the way an undo or a reset arrives.
    const refused = await stepUp(req)
    if (refused) return refused

    // The link first, by its own write: Better Auth's rows join no Payload
    // transaction, and the address gone with its link left would be the
    // provider still opening the account. A failure after this leaves the
    // address, to remove again.
    if (link) await internalAdapter.deleteAccount(link.id)

    await updateEmailRows({
      mutate: (current) =>
        current.filter((candidate) => candidate.address !== address),
      payload,
      req,
      userId: user.id,
    })

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail: link
            ? `A secondary email address was removed by the account holder, and the ${provider} sign-in that used it was disconnected.`
            : 'A secondary email address was removed by the account holder.',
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
        msg: 'remove-email: failed writing the journal entry',
        userId: user.id,
      })
    }

    return Response.json({ ok: true })
  },
}
