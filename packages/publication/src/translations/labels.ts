import type { LabelFunction } from 'payload'

import { translations, type PublicationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/** Returns a label or a description function, read at render time. */
export const tr =
  (key: PublicationTranslationKeys) =>
  ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
    t(key as never)

/** Returns one string per language, for a slot Payload takes as a record. */
const everyLanguage = (
  pick: (file: PluginDefaultTranslationsObject) => string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(translations).map(([language, { translations: file }]) => [
      language,
      pick(file),
    ]),
  )

/**
 * The admin panel group the plugin's collections sit under, per language: a
 * group label is the one string Payload takes as a record rather than
 * through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.publication.group)
