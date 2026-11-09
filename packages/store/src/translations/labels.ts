import type { LabelFunction } from 'payload'

import type { WeightUnit } from '../options'
import { translations, type StoreTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

/** A label or a description, read at render time. */
export const tr =
  (key: StoreTranslationKeys) =>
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

type Key = Parameters<typeof tr>[0]

/** A description with a translated value in it: the weight unit a rule uses. */
export const trWith =
  (key: Key, vars: Record<string, Key>): LabelFunction =>
  ({ t }) =>
    t(
      key as never,
      Object.fromEntries(
        Object.entries(vars).map(([name, value]) => [name, t(value as never)]),
      ),
    )

/** The key of a weight unit's name, for a description that names the unit a rule is written in. */
export const weightUnitKey = (unit: WeightUnit) =>
  `store:weightUnits.${unit}` as const

/**
 * The panel group the module's collections sit under, per language: the one
 * string Payload takes as a record rather than through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.store.group)
