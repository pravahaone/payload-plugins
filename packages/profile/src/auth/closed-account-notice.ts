import { createPayloadRequest, type BasePayload, type Payload } from 'payload'

import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'

import { getRecoveryEndTime } from '../account/address-claim'
import { takeTurn } from '../account/take-turn'
import { getEmailOwner, normalizeEmail } from '../account/user-emails'
import { resolveEmailLocale } from '../email/email-locale'
import { runTaskAfterResponse, sendAuthMessage } from './auth-mail'

/**
 * The routes that take an address and answer a closed account's, or another
 * account's added address, as they answer one nobody holds: Better Auth sees
 * neither, so each says its usual words and sends nothing.
 */
export const HELD_ADDRESS_ROUTES = new Set([
  '/sign-up/email',
  '/sign-in/email',
  '/sign-in/magic-link',
  '/email-otp/send-verification-otp',
  '/request-password-reset',
  '/email-otp/request-password-reset',
  '/forget-password/email-otp',
  '/send-verification-email',
])

/** How long an account's addresses are left alone once one was written to. */
const NOTICE_EVERY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the key-value store's key for the last notice to an account's
 * addresses. It is kept by the account's id, so the store holds nothing of
 * an address and erasure finds it whatever the account held.
 */
export const buildClosedNoticeKey = (account: number | string): string =>
  `profile:closed-notice:${String(account)}`

/**
 * Emails an address that a signed-out request answered as nobody's, though an
 * account here holds it. A closed one, while it can still be restored: when it
 * was closed, until when it can come back, and how. A live one that holds it as
 * an added address, not its sign-in address: that it does not sign in, and what
 * does. The screen answers as it does for anyone, so only the inbox learns it.
 * At most one message a day to an account's addresses, so no form can fill an
 * inbox. Nothing for an address that signs in already, an erased or
 * memorialized account, or a closed one past its window.
 */
export const sendHeldAddressNotice = async (
  payload: BasePayload,
  email: string,
): Promise<void> => {
  const address = normalizeEmail(email)
  const found = await getEmailOwner({ address, payload })
  const owner = found?.owner

  if (!owner || owner.erasedAt || owner.memorializedAt) return
  if (!owner.deletedAt && found.row.isPrimary) return

  const until = getRecoveryEndTime(payload, owner)

  if (owner.deletedAt && Date.now() >= until) return

  // The wait starts before the send, and under a lock on the owner's row,
  // so a burst of requests sends one.
  const waitLeft = await takeTurn(
    await createPayloadRequest({ payload: payload as Payload }),
    {
      account: owner.id,
      everyMs: NOTICE_EVERY_MS,
      key: buildClosedNoticeKey(owner.id),
    },
  )
  if (waitLeft > 0) return

  const locale = resolveEmailLocale(payload, {
    preferred: owner.preferredLocale,
  })

  if (!owner.deletedAt) {
    await runTaskAfterResponse(payload, () =>
      sendAuthMessage(payload, {
        email: address,
        kind: 'addedAddress',
        locale,
      }),
    )
    return
  }

  const day = (at: number | string) =>
    formatDateTime(
      new Date(at).toISOString(),
      getFormattingLocale(locale, getSiteCountry(payload)),
      getReaderTimezone(payload, owner),
      { dateStyle: 'long' },
    )

  const values = { closed: day(owner.deletedAt), until: day(until) }
  await runTaskAfterResponse(payload, () =>
    sendAuthMessage(payload, {
      email: address,
      kind: 'closedAccount',
      locale,
      values,
    }),
  )
}
