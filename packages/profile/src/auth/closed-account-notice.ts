import type { BasePayload } from 'payload'

import {
  formatDateTime,
  formattingLocale,
  readerZoneOf,
  siteCountryOf,
} from '@pravahaone/shared'
import { hashToken } from '@pravahaone/shared/payload'

import { recoveryEndsAt } from '../account/address-claim'
import { findEmailOwner, normalizeEmail } from '../account/user-emails'
import { emailLocaleFor } from '../email/context'
import { afterAnswer, sendAuthMessage } from './auth-mail'

/**
 * The routes that take an address and answer a closed account's, or another
 * account's added address, as they answer one nobody holds: Better Auth sees
 * neither, so each says its usual words and sends nothing.
 */
export const HELD_ADDRESS_DOORS = new Set([
  '/sign-up/email',
  '/sign-in/email',
  '/sign-in/magic-link',
  '/email-otp/send-verification-otp',
  '/request-password-reset',
  '/email-otp/request-password-reset',
  '/forget-password/email-otp',
  '/send-verification-email',
])

/** How long an address that was written to is left alone. */
const NOTICE_EVERY_MS = 24 * 60 * 60 * 1000

/**
 * Mails an address that a door answered as nobody's, though an account here
 * holds it. A closed one, while it can still be restored: when it was
 * closed, until when it can come back, and how. A live one that holds it as
 * an added address, not its sign-in address: that it does not sign in, and
 * what does. The screen answers as it does for anyone, so only the inbox
 * learns it. At most one message a day to an address, so no form can fill
 * an inbox. Nothing for an address that signs in already, an erased or
 * memorialized account, or a closed one past its window.
 */
/**
 * Returns the key-value store's key for the last notice to an address: its
 * hash, so the store holds no address and erasure can find it.
 */
export const closedNoticeKey = (address: string): string =>
  `profile:closed-notice:${hashToken(normalizeEmail(address))}`

export const tellHeldAddress = async (
  payload: BasePayload,
  email: string,
): Promise<void> => {
  const address = normalizeEmail(email)
  const found = await findEmailOwner({ address, payload })
  const owner = found?.owner

  if (!owner || owner.erasedAt || owner.memorializedAt) return
  if (!owner.deletedAt && found.row.isPrimary) return

  const until = recoveryEndsAt(payload, owner)

  if (owner.deletedAt && Date.now() >= until) return

  // The wait starts before the send, so a burst of requests sends one.
  const waitKey = closedNoticeKey(address)
  const last = await payload.kv.get<{ at: number }>(waitKey)

  if (last && Date.now() - last.at < NOTICE_EVERY_MS) return

  await payload.kv.set(waitKey, { at: Date.now() })

  const locale = emailLocaleFor(payload, { preferred: owner.preferredLocale })

  if (!owner.deletedAt) {
    await afterAnswer(payload, () =>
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
      formattingLocale(locale, siteCountryOf(payload)),
      readerZoneOf(payload, owner),
      { dateStyle: 'long' },
    )

  const values = { closed: day(owner.deletedAt), until: day(until) }
  await afterAnswer(payload, () =>
    sendAuthMessage(payload, {
      email: address,
      kind: 'closedAccount',
      locale,
      values,
    }),
  )
}
