import type { BasePayload, PayloadRequest } from 'payload'

import { createToken } from '@pravahaone/shared/payload'

import { sendAuthMessage } from '../auth/auth-mail'
import { emailLocaleFor, preferredLocaleOf } from '../email/context'
import type { UserEmailRow } from './user-emails'

// Fourteen days: whoever this protects may have lost easy access to the
// account and check the old inbox rarely; a week risks being too short.
const REVERT_TTL_MS = 1000 * 60 * 60 * 24 * 14

const revertTokenExpiry = (): string =>
  new Date(Date.now() + REVERT_TTL_MS).toISOString()

/**
 * When a row's revert link was armed, which is when its address lost
 * primary, from the link's expiry.
 */
// shortcut: read back from the expiry, so a change of REVERT_TTL_MS shifts it for links already out; store the armed time on the row if the lifetime ever changes.
export const revertArmedAt = (expiresAt: number): number =>
  expiresAt - REVERT_TTL_MS

/**
 * Whether an undo link mailed for an email change is still live on any of
 * the account's addresses: while it is, closing the account would kill the
 * one way back for whoever did not make the change.
 */
export const undoLinkLive = (
  rows: readonly Pick<UserEmailRow, 'revertTokenExpiresAt'>[] = [],
): boolean =>
  rows.some(
    (row) =>
      row.revertTokenExpiresAt &&
      new Date(row.revertTokenExpiresAt).getTime() >= Date.now(),
  )

/** The accounts an undo is asking Better Auth to mail a reset for, right now. */
const undoResets = new Set<string>()

/**
 * Runs `send`, the undo's request for a password reset, so that the mail it
 * causes says why the password is gone. Better Auth hands its mail callback
 * nothing a caller can set, and only this process can add to the set, so no
 * request from outside can ask for that wording.
 */
export const asUndoReset = async (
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

/** The reset mail an account is due: the undo's, once, while one is being sent; else the ordinary one. */
export const resetMailKind = (
  userId: string,
): 'resetAfterUndo' | 'resetPassword' =>
  undoResets.delete(userId) ? 'resetAfterUndo' : 'resetPassword'

/**
 * Arms a revert link, in place, on the row a new address just took primary
 * from on a verified account, in the same write (`mirrorPrimaryEmail` runs in
 * `beforeChange`). The token is its own, never the newsletter's, so widening
 * one never widens the other. Returns it for the caller to mail.
 */
export const armRevertToken = (row: UserEmailRow): string => {
  const token = createToken()

  row.revertToken = token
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
  /** The write that armed the token: inside its transaction the notice waits for its commit. */
  req?: PayloadRequest
  token: string
}): Promise<void> => {
  // The account now carries the new address; its locale is the reader's.
  const locale = emailLocaleFor(payload, {
    preferred: await preferredLocaleOf(payload, newEmail, req),
  })
  const url = `${payload.config.serverURL}/${locale}/account/revert-email?token=${encodeURIComponent(token)}`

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
