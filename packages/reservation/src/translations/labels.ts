import { createLabelHelpers } from '@pravahaone/shared/payload'

import { translations, type ReservationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  ReservationTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** A label or a description, read at render time. */
export const { tr } = labels

/** One string in every language, for a slot Payload takes as a record. */
export const { everyLanguage } = labels

/**
 * The admin panel group of the plugin's collections, per language: a group
 * label is the one string Payload takes as a record rather than through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.reservation.group)
