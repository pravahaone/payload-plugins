import type { BasePayload } from 'payload'

/** The site's default locale, from Payload's `localization`; English where it has none. */
export const defaultLocaleOf = (payload: BasePayload): string =>
  payload.config.localization ? payload.config.localization.defaultLocale : 'en'

/** Whether `code` is one of the site's locales; only English is, where it has no `localization`. */
export const isSiteLocale = (
  payload: BasePayload,
  code: unknown,
): code is string =>
  typeof code === 'string' &&
  (payload.config.localization
    ? payload.config.localization.localeCodes
    : ['en']
  ).includes(code)
