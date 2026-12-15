import { createLabelHelpers } from '@pravahaone/shared/payload'

import { translations, type ProfileTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  ProfileTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** A label or a description, read at render time. */
export const { tr } = labels

/** One string in every language, for a slot Payload takes as a record. */
const { everyLanguage } = labels

/** Returns the admin panel group of the plugin's collections, per language. */
export const groupLabel = everyLanguage((file) => file.profile.group)
