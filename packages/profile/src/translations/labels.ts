import type { LabelFunction } from 'payload'

import { translations, type ProfileTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/** A label or a description, read at render time. */
export const tr =
  (key: ProfileTranslationKeys) =>
  ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
    t(key as never)

/** One string in every language, for a slot Payload takes as a record. */
const everyLanguage = (
  pick: (file: PluginDefaultTranslationsObject) => string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(translations).map(([language, { translations: file }]) => [
      language,
      pick(file),
    ]),
  )

/** Returns the admin panel group of the plugin's collections, per language. */
export const groupLabel = everyLanguage((file) => file.profile.group)
