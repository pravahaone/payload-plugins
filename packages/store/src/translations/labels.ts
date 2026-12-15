import type { LabelFunction } from 'payload'

import { createLabelHelpers } from '@pravahaone/shared/payload'

import type { WeightUnit } from '../options'
import { translations, type StoreTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  StoreTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** Returns a label or description that Payload translates at render time. */
export const { tr } = labels

/** Returns one string per language, for a setting Payload takes as a record. */
const { everyLanguage } = labels

type Key = Parameters<typeof tr>[0]

/** Returns a description that has translated values, such as a unit, in it. */
export const translateWithValues =
  (key: Key, vars: Record<string, Key>): LabelFunction =>
  ({ t }) =>
    t(
      key as never,
      Object.fromEntries(
        Object.entries(vars).map(([name, value]) => [name, t(value as never)]),
      ),
    )

/** Returns the translation key of a weight unit's name. */
export const getWeightUnitKey = (unit: WeightUnit) =>
  `store:weightUnits.${unit}` as const

/**
 * The admin group the plugin's collections sit under, per language: the one
 * string Payload takes as a record rather than through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.store.group)
