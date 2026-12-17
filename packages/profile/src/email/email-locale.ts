import type { BasePayload, PayloadRequest } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

/** Returns the first path segment of a link's Better Auth `callbackURL`. */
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
 * Returns the locale an email about an account is written in: the account's
 * preferred locale, else the locale of the page they were on (the link's
 * `callbackURL`, `/{locale}/account`), else the app's default. Each is
 * checked against the app's current locales, since a stored preference can
 * outlive the locale it names.
 */
export const resolveEmailLocale = (
  payload: BasePayload,
  { preferred, url }: { preferred?: unknown; url?: string },
): string => {
  if (isSiteLocale(payload, preferred)) return preferred
  const fromPage = localeInCallback(url)
  if (isSiteLocale(payload, fromPage)) return fromPage
  return getDefaultLocale(payload)
}

/**
 * Returns the preferred locale of the account an address belongs to, or
 * undefined. Given the `req` of a write that changed the address, it reads
 * inside that write's transaction, where the new address already stands.
 */
export const getPreferredLocaleByEmail = async (
  payload: BasePayload,
  email: string,
  req?: PayloadRequest,
): Promise<string | undefined> => {
  const user = (await payload.findOne({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    req,
    select: { preferredLocale: true },
    where: { email: { equals: email } },
  })) as { preferredLocale?: null | string } | null
  return user?.preferredLocale ?? undefined
}

/**
 * Returns the preferred locale of the account a number belongs to, for the
 * one sender that holds only a number. A number being verified is not yet
 * the account's `phoneNumber`, so it is looked for in `phones` too, where
 * only one account lists it. Undefined when no account has it.
 */
export const getPreferredLocaleByPhone = async (
  payload: BasePayload,
  phoneNumber: string,
): Promise<string | undefined> => {
  const verified = (await payload.findOne({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    select: { preferredLocale: true },
    where: { phoneNumber: { equals: phoneNumber } },
  })) as { preferredLocale?: null | string } | null
  if (verified) return verified.preferredLocale ?? undefined
  const { docs } = (await payload.find({
    collection: 'users',
    depth: 0,
    limit: 2,
    overrideAccess: true,
    pagination: false,
    select: { preferredLocale: true },
    where: { 'phones.number': { equals: phoneNumber } },
  })) as { docs: { preferredLocale?: null | string }[] }
  return docs.length === 1 ? (docs[0]?.preferredLocale ?? undefined) : undefined
}
