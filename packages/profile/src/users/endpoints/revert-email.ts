import type { Endpoint } from 'payload'

import {
  hashToken,
  readJsonBody,
  createRefusalError,
  throwOnBulkErrors,
} from '@pravahaone/shared/payload'

import { clearAccountDeletionRequest } from '../../account/account-deletion'
import {
  runAsUndoReset,
  getRevertIssuedAt,
} from '../../account/email-change-revert'
import { updateEmailRows, type UserEmailRow } from '../../account/user-emails'
import { getAuth } from '../../auth/instance'
import { isSecondStepOn } from '../../auth/sync-second-step-flag'
import { resolveEmailLocale } from '../../email/email-locale'
import { getSiteOrigin } from '../../lib/site-origin'
import type { User } from '../../types'

/**
 * The `POST /api/users/revert-email` endpoint, which redeems the link
 * `syncPrimaryEmail` emails to an address that just lost primary, making it
 * primary again. The token is the authorization and no session is needed, since
 * the owner may have lost the account. POST, behind a click on the landing
 * page, so a mail scanner's prefetch reverts nothing.
 *
 * The link is for a change the owner did not make, so whoever made it is left
 * no way back in: every other address goes, every session ends, the password
 * goes until it is set again through the restored address, and so do two-factor
 * and the provider links and passkeys made since the change. Better Auth's
 * adapter joins no Payload transaction, so the order stands in for one: every
 * step before the address write can be repeated, and that write alone spends
 * the token, so a failure part-way leaves the link usable.
 */
export const revertEmailEndpoint: Endpoint = {
  method: 'post',
  path: '/revert-email',
  handler: async (req) => {
    const { payload } = req

    const invalid = () =>
      createRefusalError(
        400,
        'profile.refusals.linkInvalid',
        'That link is no longer valid.',
      )

    const body = await readJsonBody<{ token?: unknown }>(req)

    const token = typeof body.token === 'string' ? body.token : ''

    if (!token) throw invalid()

    const tokenHash = hashToken(token)

    // `trash: true`, to find a closed account and refuse it below.
    const owner = (await payload.findOne({
      collection: 'users',
      where: { 'emails.revertTokenHash': { equals: tokenHash } },
      depth: 0,
      trash: true,
      overrideAccess: true,
      // The token is hidden from every read; the row is found by it below.
      showHiddenFields: true,
      req,
    })) as User | null

    const row = owner?.emails?.find(
      (candidate) => candidate.revertTokenHash === tokenHash,
    )

    if (!owner || !row) throw invalid()

    const expiresAt = row.revertTokenExpiresAt
      ? new Date(row.revertTokenExpiresAt).getTime()
      : 0

    if (!expiresAt || expiresAt < Date.now()) throw invalid()

    const ownerId = owner.id

    // A bearer link never changes a closed, memorialized or erased account.
    if (owner.deletedAt || owner.memorializedAt || owner.erasedAt) {
      throw invalid()
    }

    // Already primary again: the token is cleared and nothing else changes.
    if (row.isPrimary) {
      await updateEmailRows({
        mutate: (rows) =>
          rows.map((candidate) =>
            candidate.address === row.address
              ? {
                  ...candidate,
                  revertTokenHash: null,
                  revertTokenExpiresAt: null,
                }
              : candidate,
          ),
        payload,
        req,
        userId: ownerId,
      })

      return Response.json({ alreadyReverted: true, ok: true })
    }

    const userId = String(ownerId)
    const changedAt = getRevertIssuedAt(expiresAt)
    const since = (made: { createdAt?: Date | string }) =>
      new Date(made.createdAt ?? 0).getTime() >= changedAt

    // Every other address: a row carries no date, so one added and confirmed
    // since the change cannot be told from an older one.
    const leaves = (candidate: UserEmailRow) =>
      candidate.address !== row.address
    const left = (owner.emails ?? []).filter(leaves)
    const linkedThroughThem = new Set(
      left.map((candidate) => candidate.linkedAccountId),
    )

    const auth = getAuth(payload)
    const { adapter, internalAdapter } = await auth.$context

    // Whoever changed the address knew the password, so it goes too; a
    // reset creates it again.
    const accounts = (await internalAdapter.findAccounts(userId)).filter(
      (account) =>
        account.providerId === 'credential' ||
        since(account) ||
        linkedThroughThem.has(account.id),
    )
    for (const account of accounts) {
      await internalAdapter.deleteAccount(account.id)
    }
    const links = accounts.filter(
      (account) => account.providerId !== 'credential',
    )

    const everyPasskey = await adapter.findMany<{
      createdAt?: Date | string
      id: string
    }>({
      model: 'passkey',
      where: [{ field: 'userId', value: userId }],
    })
    const passkeys = everyPasskey.filter(since)
    for (const passkey of passkeys) {
      await adapter.delete({
        model: 'passkey',
        where: [{ field: 'id', value: passkey.id }],
      })
    }

    // Two-factor goes whatever its date: with the password, whoever made the
    // change could read an older secret and new backup codes. The owner turns
    // it on again; `twoFactorEnabled` follows in the address write, on where
    // an older passkey is left.
    await adapter.deleteMany({
      model: 'twoFactor',
      where: [{ field: 'userId', value: userId }],
    })

    // A reset link asked for before now would set a password without the
    // restored inbox; its row holds the user's id.
    await adapter.deleteMany({
      model: 'verification',
      where: [{ field: 'value', value: userId }],
    })

    // An address added and not yet confirmed would be one more way in.
    throwOnBulkErrors(
      await payload.delete({
        collection: 'pending-email-links',
        where: { owner: { equals: ownerId } },
        overrideAccess: true,
        req,
      }),
    )

    // A closure asked for and not yet confirmed goes too: its link went to
    // the address that took over.
    if (owner.deletionTokenHash) {
      await clearAccountDeletionRequest({ payload, req, userId: ownerId })
    }

    await internalAdapter.deleteUserSessions(userId)

    // A revert sets no revert link for the address it undoes.
    req.context.skipEmailChangeNotice = true

    // One write: this row is promoted with its token cleared, every other
    // address is removed, and `users.email` follows.
    await updateEmailRows({
      extra: {
        email: row.address,
        emailVerified: true,
        twoFactorEnabled: isSecondStepOn(payload, {
          app: false,
          passkey: everyPasskey.length > passkeys.length,
        }),
      },
      mutate: (rows) =>
        rows
          .filter((candidate) => !leaves(candidate))
          .map((candidate) =>
            candidate.address === row.address
              ? {
                  ...candidate,
                  isPrimary: true,
                  revertTokenHash: null,
                  revertTokenExpiresAt: null,
                }
              : candidate,
          ),
      payload,
      req,
      userId: ownerId,
    })

    // Again, for a session opened through an address that has now left.
    // Best-effort from here on: the token is spent.
    try {
      await internalAdapter.deleteUserSessions(userId)
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'revert-email: failed ending sessions after the address write',
        userId: ownerId,
      })
    }

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail:
            'Email address change reverted via the emailed "undo" link. ' +
            'Removed every other address, which can be added again: ' +
            `${left.map((candidate) => candidate.address).join(', ')}. Also ` +
            `removed: the password; ${links.length} provider link(s) made ` +
            'since the change or through a removed address; ' +
            `${passkeys.length} passkey(s) made since the change; ` +
            'two-factor. Every session ended.',
          event: 'email-changed',
          user: ownerId,
          // Whoever held the link acted; Payload would otherwise stamp the
          // browser's session.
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
        msg: 'revert-email: failed writing the journal entry',
        userId: ownerId,
      })
    }

    // Better Auth's own reset, to the restored address, in the undo's words.
    try {
      const locale = resolveEmailLocale(payload, {
        preferred: owner.preferredLocale,
      })
      await runAsUndoReset(userId, () =>
        auth.api.requestPasswordReset({
          body: {
            email: row.address,
            redirectTo: `${getSiteOrigin(payload)}/${locale}/login/reset-password`,
          },
        }),
      )
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'revert-email: failed sending the password reset',
        userId: ownerId,
      })
    }

    return Response.json({ ok: true })
  },
}
