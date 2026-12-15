import { sanitizeFallbackLocale, type Payload } from 'payload'

import { getLocalizedLabel, type LocalizedLabel } from '@pravahaone/shared'

const said = (text: string | undefined): text is string =>
  typeof text === 'string' && text.trim() !== ''

/**
 * Returns the app's own text from its config in `locale`: a string as it
 * is; from a record by locale, the locale's own, else the locales it falls
 * back to under the app's localization, else the default locale's, else the
 * first there is. `undefined` where there is no text.
 */
export const getLocalizedText = (
  text: LocalizedLabel | null | undefined,
  locale: string,
  payload: Pick<Payload, 'config'>,
): string | undefined => {
  if (text === null || text === undefined) return undefined
  if (typeof text === 'string') return said(text) ? text : undefined
  if (said(text[locale])) return text[locale]
  const { localization } = payload.config
  if (!localization) return getLocalizedLabel(text, null, 'en') || undefined
  const fallback = sanitizeFallbackLocale({
    fallbackLocale: undefined as never,
    locale,
    localization,
  })
  for (const code of [fallback].flat()) {
    if (typeof code === 'string' && said(text[code])) return text[code]
  }
  return getLocalizedLabel(text, null, localization.defaultLocale) || undefined
}
