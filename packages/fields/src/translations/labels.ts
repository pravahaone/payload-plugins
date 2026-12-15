import type { LabelFunction } from 'payload'

import { translations, type FieldsTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/**
 * Returns a label or a description for a key, read in the admin panel's
 * language at render time.
 */
export const translateLabel =
  (key: FieldsTranslationKeys) =>
  ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
    t(key as never)

/**
 * Returns one string in every language, for a slot Payload takes as a record.
 */
export const buildStaticLabel = (
  pick: (file: PluginDefaultTranslationsObject) => string,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(translations).map(([language, { translations: file }]) => [
      language,
      pick(file),
    ]),
  )
