import type { LabelFunction } from 'payload'

import { translations, type LocationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/** A label or a description, read at render time. */
export const tr =
  (key: LocationTranslationKeys) =>
  ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
    t(key as never)

/** One string in every language, for a slot Payload takes as a record. */
export const everyLanguage = (
  pick: (file: PluginDefaultTranslationsObject) => string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(translations).map(([language, { translations: file }]) => [
      language,
      pick(file),
    ]),
  )
