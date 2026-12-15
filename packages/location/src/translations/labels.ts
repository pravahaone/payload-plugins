import { createLabelHelpers } from '@pravahaone/shared/payload'

import { translations, type LocationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  LocationTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** A label or a description, read at render time. */
export const { tr } = labels

/** One string in every language, for a slot Payload takes as a record. */
export const { everyLanguage } = labels
