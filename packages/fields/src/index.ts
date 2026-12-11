import type { Config } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import { reencryptCommand } from './reencrypt-command'
import { translations } from './translations'

/**
 * The fields' panel strings, merged into each language the site enabled
 * (English where a language has none), the site's own values winning, as
 * Payload's plugins merge theirs, and the `fields:reencrypt` command. A
 * plugin that builds a collection on these
 * fields installs it; installing it twice changes nothing.
 */
export const payloadFields =
  () =>
  (config: Config): Config => {
    // Plugins run before sanitizing, so no `supportedLanguages` means `en`.
    // The shared package's `mergeTranslations` rule, repeated here: this
    // plugin depends on no other package of this repository, so any Payload
    // project can install it alone.
    const languages = config.i18n?.supportedLanguages
      ? Object.keys(config.i18n.supportedLanguages)
      : ['en']
    const ours = Object.fromEntries(
      languages.map((language) => [
        language,
        (translations[language as keyof typeof translations] ?? translations.en)
          .translations,
      ]),
    )
    config.i18n = {
      ...config.i18n,
      translations: deepMergeSimple(ours, config.i18n?.translations ?? {}),
    }
    const cli = config.cli || {}
    config.cli = {
      ...cli,
      commands: { 'fields:reencrypt': reencryptCommand, ...cli.commands },
    }
    return config
  }
