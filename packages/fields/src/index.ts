import type { Config } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import type { PayloadFieldsOptions } from './options'
import { reencryptCommand } from './reencrypt-command'
import { translations } from './translations'

export type { PayloadFieldsOptions } from './options'

/**
 * Returns the plugin that merges the fields' admin panel strings into each
 * language the app enables, under the app's own values, and adds the
 * `fields:reencrypt` command; with `disabled`, the strings alone.
 * Installing it twice changes nothing.
 * @example
 * plugins: [payloadFields()]
 */
export const payloadFields =
  (options: PayloadFieldsOptions = {}) =>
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
    // The labels read the strings, so a disabled plugin keeps them, and
    // `cli: false` turns Payload's CLI off, which the command must not undo.
    if (options.disabled || config.cli === false) return config

    config.cli = {
      ...config.cli,
      commands: {
        'fields:reencrypt': reencryptCommand,
        ...config.cli?.commands,
      },
    }
    return config
  }
