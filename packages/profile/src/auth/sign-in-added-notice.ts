import type {
  BasePayload,
  CollectionAfterChangeHook,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import {
  formatDateTime,
  getFormattingLocale,
  getId,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'

import { resolveEmailLocale } from '../email/email-locale'
import { getProfileEmailMessages } from '../email/get-profile-email-messages'
import { getSiteOrigin } from '../lib/site-origin'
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

    const locale = resolveEmailLocale(payload, {
      preferred: user.preferredLocale,
    })
    const when = formatDateTime(
      new Date().toISOString(),
      getFormattingLocale(locale, getSiteCountry(payload)),
      getReaderTimezone(payload, user),
    )
    // An added address signs in only once it is made the sign-in address,
    // so its mail does not call it a way in.
    const names = getProfileEmailMessages(
      locale,
      getMessagingOptions(payload).messages,
    ).signInMethod
    const message: Pick<AuthMessage, 'kind' | 'url' | 'values'> =
      added.kind === 'address'
        ? {
            kind: 'addressAdded',
            url: `${getSiteOrigin(payload)}/${locale}/account`,
            values: { address: added.address, when },
          }
        : {
            kind: 'signInAdded',
            url: `${getSiteOrigin(payload)}/${locale}/account/security`,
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
export const sendSignInAddedNoticeOnCreate: CollectionAfterChangeHook<
  AuthRow
> = async ({ collection, doc, operation, req }) => {
  if (operation !== 'create' || !doc.user) return doc
  const added: SignInAdded =
    collection.slug === 'passkeys'
      ? { kind: 'passkey' }
      : doc.providerId === 'credential'
        ? { kind: 'password' }
        : { kind: 'provider', provider: doc.providerId ?? '' }
  await sendSignInAddedNotice(
    req.payload,
    { added, userId: getId(doc.user) },
    req,
  )
  return doc
}
