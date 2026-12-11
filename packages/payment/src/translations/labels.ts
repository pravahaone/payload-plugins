import { labelHelpers } from '@pravahaone/shared/payload'

import {
  translations,
  type PaymentTranslationKeys,
  type PaymentTranslations,
} from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = labelHelpers<
  PaymentTranslationKeys,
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
export const groupLabel = everyLanguage((file) => file.payment.group)

/**
 * A global's description by language: Payload's client config copies a
 * global's through as it is, so a function there reaches React, which
 * refuses it.
 */
export const globalDescription = (
  key: (strings: PaymentTranslations['payment']) => string,
): Record<string, string> => everyLanguage((file) => key(file.payment))
