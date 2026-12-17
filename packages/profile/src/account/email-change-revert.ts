import type { BasePayload, PayloadRequest } from 'payload'

import { createToken, hashToken } from '@pravahaone/shared/payload'

import { sendAuthMessage } from '../auth/auth-mail'
import {
  resolveEmailLocale,
  getPreferredLocaleByEmail,
} from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'
import type { UserEmailRow } from './user-emails'

// Fourteen days: the person this protects may check the old inbox rarely.
const REVERT_TTL_MS = 1000 * 60 * 60 * 24 * 14

const revertTokenExpiry = (): string =>
  new Date(Date.now() + REVERT_TTL_MS).toISOString()

/**
 * Returns when a row's revert link was issued, read back from its expiry: a
 * change to `REVERT_TTL_MS` shifts it for links already sent.
 */
export const getRevertIssuedAt = (expiresAt: number): number =>
  expiresAt - REVERT_TTL_MS

/**
 * Returns whether an email change's undo link is live on any of the
 * account's addresses, which closing the account would end.
 */
export const isRevertLinkLive = (
  rows: readonly Pick<UserEmailRow, 'revertTokenExpiresAt'>[] = [],
): boolean =>
  rows.some(
    (row) =>
      row.revertTokenExpiresAt &&
      new Date(row.revertTokenExpiresAt).getTime() >= Date.now(),
  )

/** The accounts an undo is asking Better Auth to send a reset email for. */
const undoResets = new Set<string>()

/**
 * Runs `send`, the undo's request for a password reset, so that the mail it
 * causes says why the password is gone. Better Auth hands its mail callback
 * nothing a caller can set, and only this process can add to the set, so no
 * request from outside can ask for that wording.
 */
export const runAsUndoReset = async (
  userId: string,
  send: () => Promise<unknown>,
): Promise<void> => {
  undoResets.add(userId)
  try {
    await send()
  } finally {
    undoResets.delete(userId)
  }
}

/** Returns the undo's reset email, once, while one is sent; else the usual. */
export const getResetMailKind = (
  userId: string,
): 'resetAfterUndo' | 'resetPassword' =>
  undoResets.delete(userId) ? 'resetAfterUndo' : 'resetPassword'

/**
 * Sets a revert link's token, in place, on the row a new address just took
 * primary from on a verified account, in the same write (`syncPrimaryEmail`
 * runs in `beforeChange`). The token is its own, separate from the
 * newsletter's. Returns it for the caller to email.
 */
export const setRevertToken = (row: UserEmailRow): string => {
  const token = createToken()

  row.revertTokenHash = hashToken(token)
  row.revertTokenExpiresAt = revertTokenExpiry()

  return token
}

/**
 * Mails the old address the revert link, queued with the change's write when
 * given its `req`. The calling hook logs a failure and never fails the change.
 */
export const sendEmailChangeRevertNotice = async ({
  newEmail,
  payload,
  previousAddress,
  req,
  token,
}: {
  newEmail: string
  payload: BasePayload
  previousAddress: string
  /** The write's request: in a transaction, the email waits for its commit. */
  req?: PayloadRequest
  token: string
}): Promise<void> => {
  // The account now carries the new address; its locale is the reader's.
  const locale = resolveEmailLocale(payload, {
    preferred: await getPreferredLocaleByEmail(payload, newEmail, req),
  })
  const url = `${getSiteOrigin(payload)}/${locale}/account/revert-email?token=${encodeURIComponent(token)}`

  await sendAuthMessage(
    payload,
    {
      email: previousAddress,
      kind: 'revertEmail',
      locale,
      url,
      values: { next: newEmail, previous: previousAddress },
    },
    { req },
  )
}
