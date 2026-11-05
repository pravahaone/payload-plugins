import type { Language } from '@payloadcms/translations'

import type { enTranslations } from './languages/en'

/** The English strings, which every other language is typed against. */
export type PluginDefaultTranslationsObject = typeof enTranslations

/** One language of the namespace, as Payload's language files are. */
export type PluginLanguage = Language<PluginDefaultTranslationsObject>
