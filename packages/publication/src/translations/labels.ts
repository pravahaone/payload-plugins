import { createLabelHelpers } from '@pravahaone/shared/payload'

import { translations, type PublicationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  PublicationTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** Returns a label or a description function, read at render time. */
export const { tr } = labels

/** Returns one string per language, for a slot Payload takes as a record. */
const { everyLanguage } = labels

/**
 * The admin panel group the plugin's collections sit under, per language: a
 * group label is the one string Payload takes as a record rather than
 * through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.publication.group)
