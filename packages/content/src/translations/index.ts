import type {
  NestedKeysStripped,
  SupportedLanguages,
} from '@payloadcms/translations'

import { en } from './languages/en'
import { es } from './languages/es'
import type { PluginDefaultTranslationsObject } from './types'

/**
 * The `content` namespace by Payload's language code, as Payload's plugins
 * keep theirs. The plugin merges it for the languages the config enables.
 * Another language is its file in `languages/` and its line here.
 */
export const translations = {
  en,
  es,
} satisfies SupportedLanguages<PluginDefaultTranslationsObject>

/** The namespace's strings, for an admin component's `useTranslation`. */
export type ContentTranslations = PluginDefaultTranslationsObject

/** A key of the namespace as `t()` takes it: `content:…`. */
export type ContentTranslationKeys = NestedKeysStripped<ContentTranslations>

/**
 * The keys under a prefix, without it: `'limit'` for
 * `content:listing.limit`.
 */
export type ContentKeyUnder<P extends string> =
  ContentTranslationKeys extends infer K
    ? K extends `${P}${infer Rest}`
      ? Rest
      : never
    : never
