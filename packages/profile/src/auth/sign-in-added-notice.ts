import type {
  BasePayload,
  CollectionAfterChangeHook,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { messagingOptions } from '@pravahaone/payload-messaging/server'
import {
  formatDateTime,
  formattingLocale,
  idOf,
  readerZoneOf,
  siteCountryOf,
} from '@pravahaone/shared'

import { emailLocaleFor } from '../email/context'
import { profileEmailMessages } from '../email/messages'
import { sendAuthMessage, type AuthMessage } from './auth-mail'

/**
 * The age under which an account is still being set up: its first ways in
 * are not reported.
 */
const NEW_ACCOUNT_MS = 10 * 60 * 1000

/** What was added, as the mail names it. */
export type SignInAdded =
  | { address: string; kind: 'address' }
  | { kind: 'passkey' }
  | { kind: 'password' }
  | { kind: 'provider'; provider: string }

/** A Better Auth account or passkey row, as far as this hook reads it. */
type AuthRow = TypeWithID & {
  providerId?: null | string
  user?: null | number | string | { id: number | string }
}

/**
 * Tells an account's owner, at the primary address, that a way to sign in
 * was added (a password, a passkey, a provider's sign-in), or another
 * address. Whoever added it may hold a session the owner does not know of,
 * and a password reset leaves each of these in place. Skipped while the
 * account is new. Queued with `req`'s write when given; a failure is logged.
 */
export const sendSignInAddedNotice = async (
  payload: BasePayload,
  { added, userId }: { added: SignInAdded; userId: number | string },
  req?: PayloadRequest,
): Promise<void> => {
  try {
    const user = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: userId,
      overrideAccess: true,
      select: {
        createdAt: true,
        deviceTimezone: true,
        email: true,
        preferredLocale: true,
        timezone: true,
      },
      req,
    })) as {
      createdAt?: string
      deviceTimezone?: null | string
      email?: null | string
      preferredLocale?: null | string
      timezone?: null | string
    }
    if (!user?.email) return
    if (
      user.createdAt &&
      Date.now() - new Date(user.createdAt).getTime() < NEW_ACCOUNT_MS
    ) {
      return
    }

    const locale = emailLocaleFor(payload, { preferred: user.preferredLocale })
    const when = formatDateTime(
      new Date().toISOString(),
      formattingLocale(locale, siteCountryOf(payload)),
      readerZoneOf(payload, user),
    )
    // An added address signs in only once it is made the sign-in address,
    // so its mail does not call it a way in.
    const names = profileEmailMessages(
      locale,
      messagingOptions(payload).messages,
    ).signInMethod
    const message: Pick<AuthMessage, 'kind' | 'url' | 'values'> =
      added.kind === 'address'
        ? {
            kind: 'addressAdded',
            url: `${payload.config.serverURL}/${locale}/account`,
            values: { address: added.address, when },
          }
        : {
            kind: 'signInAdded',
            url: `${payload.config.serverURL}/${locale}/account/security`,
            values: {
              method:
                added.kind === 'provider'
                  ? formatMessage(locale, names.provider, {
                      provider:
                        added.provider.charAt(0).toUpperCase() +
                        added.provider.slice(1),
                    })
                  : names[added.kind],
              when,
            },
          }

    await sendAuthMessage(
      payload,
      { email: user.email, locale, ...message },
      req ? { req } : undefined,
    )
  } catch (error) {
    payload.logger.error(
      { err: error },
      'Failed to send the sign-in-added notice',
    )
  }
}

/**
 * Sends the notice when a row is created in Better Auth's account and passkey
 * collections: a row created is a way in added, by whatever route made it (the
 * Security tab, a provider linked at sign-in, a reset that sets a first
 * password).
 */
export const noticeSignInAdded: CollectionAfterChangeHook<AuthRow> = async ({
  collection,
  doc,
  operation,
  req,
}) => {
  if (operation !== 'create' || !doc.user) return doc
  const added: SignInAdded =
    collection.slug === 'passkeys'
      ? { kind: 'passkey' }
      : doc.providerId === 'credential'
        ? { kind: 'password' }
        : { kind: 'provider', provider: doc.providerId ?? '' }
  await sendSignInAddedNotice(
    req.payload,
    { added, userId: idOf(doc.user) },
    req,
  )
  return doc
}
