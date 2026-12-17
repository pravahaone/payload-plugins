import type { BasePayload } from 'payload'

import { sendAuthMessage } from '../auth/auth-mail'
import {
  resolveEmailLocale,
  getPreferredLocaleByEmail,
} from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'

/** The fields `isMergeRequestDead` reads, from a whole document or a subset. */
type MergeRequestExpiryFields = {
  loserConfirmedAt?: null | string
  loserTokenExpiresAt?: null | string
  status: string
  survivorConfirmedAt?: null | string
  survivorTokenExpiresAt?: null | string
}

/**
 * Returns whether a `pending` request can never be confirmed: a side that has
 * not confirmed holds an expired token. The daily purge marks such a request
 * `expired`; until it runs, this tells a dead one. Always `false` for any other
 * status.
 */
export const isMergeRequestDead = (
  request: MergeRequestExpiryFields,
): boolean => {
  if (request.status !== 'pending') return false

  const now = Date.now()

  const sideIsDead = (
    confirmedAt: null | string | undefined,
    tokenExpiresAt: null | string | undefined,
  ): boolean =>
    !confirmedAt &&
    Boolean(tokenExpiresAt) &&
    new Date(tokenExpiresAt as string).getTime() <= now

  return (
    sideIsDead(request.survivorConfirmedAt, request.survivorTokenExpiresAt) ||
    sideIsDead(request.loserConfirmedAt, request.loserTokenExpiresAt)
  )
}

/**
 * Mails one side's confirmation link, naming the other account's address.
 * `side` changes only the wording; both tokens redeem at the same endpoint.
 */
export const sendMergeConfirmationEmail = async ({
  memberStarted = false,
  mergeRequestId,
  otherEmail,
  payload,
  side,
  to,
  token,
}: {
  /**
   * Whether a member started it, so it runs once both sides confirm, with no
   * staff step.
   */
  memberStarted?: boolean
  mergeRequestId: number | string
  otherEmail: string
  payload: BasePayload
  side: 'loser' | 'survivor'
  to: string
  token: string
}): Promise<void> => {
  const locale = resolveEmailLocale(payload, {
    preferred: await getPreferredLocaleByEmail(payload, to),
  })
  // `side` and `by` only choose the page's words; the token decides.
  const url = `${getSiteOrigin(payload)}/${locale}/account/merge/confirm?${new URLSearchParams(
    {
      by: memberStarted ? 'member' : 'staff',
      requestId: String(mergeRequestId),
      side,
      token,
    },
  )}`

  await sendAuthMessage(payload, {
    email: to,
    kind: memberStarted
      ? side === 'survivor'
        ? 'mergeSurvivorMember'
        : 'mergeLoserMember'
      : side === 'survivor'
        ? 'mergeSurvivor'
        : 'mergeLoser',
    locale,
    url,
    values: { other: otherEmail },
  })
}
