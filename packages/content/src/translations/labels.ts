import { createLabelHelpers } from '@pravahaone/shared/payload'

import { translations, type ContentTranslationKeys } from './index'
import type { PluginDefaultTranslationsObject } from './types'

const labels = createLabelHelpers<
  ContentTranslationKeys,
  PluginDefaultTranslationsObject
>(translations)

/** A label or a description, read at render time. */
export const { tr } = labels

/** One string in every language, for a slot Payload takes as a record. */
export const { everyLanguage } = labels

/** The panel group the albums and their photos sit under, per language. */
export const albumsGroupLabel = everyLanguage((s) => s.content['albums.group'])
