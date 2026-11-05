import type { LabelFunction } from 'payload'

import { translations, type ReservationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/** A label or a description, read at render time. */
export const tr =
  (key: ReservationTranslationKeys) =>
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

/**
 * The admin panel group of the plugin's collections, per language: a group
 * label is the one string Payload takes as a record rather than through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.reservation.group)
