import type { Config } from 'payload'
import { deepMergeSimple } from 'payload/shared'

/** A plugin's strings by Payload language code; `en` is the fallback. */
type Translations = Record<string, { translations: object } | undefined> & {
  en: { translations: object }
}

/**
 * Merges a plugin's admin panel strings into `config.i18n` as Payload's
 * plugins merge theirs: for each language the app enabled (none yet means
 * `en`, since plugins run before sanitizing), English where a language has
 * none, the app's own values winning.
 */
export const mergeTranslations = (
  config: Config,
  translations: Translations,
): void => {
  config.i18n = {
    ...config.i18n,
    translations: deepMergeSimple(
      Object.fromEntries(
        Object.keys(config.i18n?.supportedLanguages ?? { en: true }).map(
          (language) => [
            language,
            (translations[language] ?? translations.en).translations,
          ],
        ),
      ),
      config.i18n?.translations ?? {},
    ),
  }
}
