import type { LabelFunction } from 'payload'

import { labelHelpers } from '@pravahaone/shared/payload'

import type { WeightUnit } from '../options'
import { translations, type StoreTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = labelHelpers<
  StoreTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** A label or a description, read at render time. */
export const { tr } = labels

/** One string in every language, for a slot Payload takes as a record. */
const { everyLanguage } = labels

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
