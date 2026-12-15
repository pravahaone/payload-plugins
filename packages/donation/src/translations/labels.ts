import { createLabelHelpers } from '@pravahaone/shared/payload'

import { translations, type DonationTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  DonationTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** Returns a label or a description that is translated at render time. */
export const { tr } = labels

/** Returns one string in every language, where Payload takes a record. */
const { everyLanguage } = labels

/**
 * The admin group label of the plugin's collections, by language: Payload
 * takes a group label as a record rather than through `t()`.
 */
export const groupLabel = everyLanguage((file) => file.donation.group)
