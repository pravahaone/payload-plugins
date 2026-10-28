import type { BasePayload, PayloadRequest } from 'payload'

import { defaultLocaleOf, isSiteLocale } from '../lib/locales'

/** The first path segment of a Better Auth `callbackURL`, if the link carries one. */
const localeInCallback = (url: string | undefined): string | undefined => {
  if (!url) return undefined
  try {
    const callback = new URL(url).searchParams.get('callbackURL')
    if (!callback) return undefined
    return new URL(callback, 'http://relative').pathname.split('/')[1]
  } catch {
    return undefined
  }
}

/**
 * The locale a message about an account is written in, in order of how much
 * the person has told us: the account's preferred locale, else the locale of
 * the page they were on (the link's `callbackURL`, which the sign-in and
 * signup forms set to `/{locale}/account`), else the site's default. Each
 * candidate is checked against the site's current locales, since a stored
 * preference can outlive the locale it names.
 */
export const emailLocaleFor = (
  payload: BasePayload,
  { preferred, url }: { preferred?: unknown; url?: string },
): string => {
  if (isSiteLocale(payload, preferred)) return preferred
  const fromPage = localeInCallback(url)
  if (isSiteLocale(payload, fromPage)) return fromPage
  return defaultLocaleOf(payload)
}

/**
 * The preferred locale of the account an address belongs to, for the senders
 * that hold only an address: a sign-in code, a link mailed to a secondary
 * address. Undefined when no account has the address or none is set. Given
 * the `req` of a write that changed the address, it reads inside that
 * write's transaction, where the new address already stands.
 */
export const preferredLocaleOf = async (
  payload: BasePayload,
  email: string,
  req?: PayloadRequest,
): Promise<string | undefined> => {
  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    select: { preferredLocale: true },
    where: { email: { equals: email } },
  })
  const user = docs[0] as { preferredLocale?: null | string } | undefined
  return user?.preferredLocale ?? undefined
}

/**
 * The preferred locale of the account a verified number belongs to, for the
 * one sender that holds only a number. Undefined when no account has it.
 */
export const preferredLocaleOfPhone = async (
  payload: BasePayload,
  phoneNumber: string,
): Promise<string | undefined> => {
  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    select: { preferredLocale: true },
    where: { phoneNumber: { equals: phoneNumber } },
  })
  const user = docs[0] as { preferredLocale?: null | string } | undefined
  return user?.preferredLocale ?? undefined
}
