import type { BasePayload } from 'payload'

/** The site's locale codes, from the Payload config. */
export const siteLocaleCodesOf = (payload: BasePayload): readonly string[] =>
  payload.config.localization ? payload.config.localization.localeCodes : ['en']

/** The site's default locale, from the Payload config. */
export const defaultLocaleOf = (payload: BasePayload): string =>
  payload.config.localization ? payload.config.localization.defaultLocale : 'en'

/** Whether `code` is one of the site's locales. */
export const isSiteLocale = (
  payload: BasePayload,
  code: unknown,
): code is string =>
  typeof code === 'string' && siteLocaleCodesOf(payload).includes(code)
