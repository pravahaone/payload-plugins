import type { BasePayload, Payload, PayloadRequest } from 'payload'

import { createToken, hashToken } from '@pravahaone/shared/payload'

import { sendAuthMessage } from '../auth/auth-mail'
import {
  resolveEmailLocale,
  getPreferredLocaleByEmail,
} from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'

// A day: the member is waiting for the mail, and a link that closes an
// account does not stay live in an inbox for long.
const ACCOUNT_DELETION_TTL_MS = 1000 * 60 * 60 * 24

const accountDeletionTokenExpiry = (): string =>
  new Date(Date.now() + ACCOUNT_DELETION_TTL_MS).toISOString()

/**
 * Sets the token that confirms closing the caller's own account and returns
 * it for emailing. Closing trashes the account (`users.deletedAt`), which can
 * be restored; the token is its own, never the email-change revert token. A
 * new request replaces the token, so only the newest link works.
 */
export const issueAccountDeletionToken = async ({
  payload,
  req,
  userId,
}: {
  payload: Payload
  req: PayloadRequest
  userId: number | string
}): Promise<string> => {
  const token = createToken()

  await payload.update({
    collection: 'users',
    id: userId,
    data: {
      deletionRequestedAt: new Date().toISOString(),
      deletionTokenHash: hashToken(token),
      deletionTokenExpiresAt: accountDeletionTokenExpiry(),
    },
    depth: 0,
    overrideAccess: true,
    req,
  })

  return token
}

/**
 * Clears a pending request, on cancel or once the link is redeemed; clearing
 * none is a no-op.
 */
export const clearAccountDeletionRequest = async ({
  payload,
  req,
  userId,
}: {
  payload: Payload
  req: PayloadRequest
  userId: number | string
}): Promise<void> => {
  await payload.update({
    collection: 'users',
    id: userId,
    data: {
      deletionRequestedAt: null,
      deletionTokenHash: null,
      deletionTokenExpiresAt: null,
    },
    depth: 0,
    overrideAccess: true,
    req,
    // The account may already be closed.
    trash: true,
  })
}

/**
 * Mails the confirmation link, and throws when it cannot: a token nobody was
 * mailed has no other way to the confirm step.
 */
export const sendAccountDeletionConfirmationEmail = async ({
  payload,
  to,
  token,
}: {
  payload: BasePayload
  to: string
  token: string
}): Promise<void> => {
  const locale = resolveEmailLocale(payload, {
    preferred: await getPreferredLocaleByEmail(payload, to),
  })
  const url = `${getSiteOrigin(payload)}/${locale}/account/delete-account/confirm?token=${encodeURIComponent(token)}`

  await sendAuthMessage(payload, {
    email: to,
    kind: 'deleteAccount',
    locale,
    url,
  })
}
