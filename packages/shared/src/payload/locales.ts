import type { BasePayload } from 'payload'

/**
 * Returns the app's locale codes from Payload's `localization`, or `['en']`
 * where it has none.
 */
export const getSiteLocaleCodes = (
  payload: Pick<BasePayload, 'config'>,
): readonly string[] =>
  payload.config.localization ? payload.config.localization.localeCodes : ['en']

/**
 * Returns the app's default locale from Payload's `localization`, or `'en'`
 * where it has none.
 */
export const getDefaultLocale = (
  payload: Pick<BasePayload, 'config'>,
): string =>
  payload.config.localization ? payload.config.localization.defaultLocale : 'en'

/** Returns whether `code` is one of the app's locales. */
export const isSiteLocale = (
  payload: Pick<BasePayload, 'config'>,
  code: unknown,
): code is string =>
  typeof code === 'string' && getSiteLocaleCodes(payload).includes(code)

/**
 * Returns the locale a document was first written in: the `sourceLocale`
 * the translate plugin keeps on it, or the default locale where the
 * document has none or names a locale the app no longer has.
 */
export const getSourceLocale = (
  payload: Pick<BasePayload, 'config'>,
  doc: unknown,
): string => {
  const code = (doc as null | undefined | { sourceLocale?: unknown })
    ?.sourceLocale
  return isSiteLocale(payload, code) ? code : getDefaultLocale(payload)
}
