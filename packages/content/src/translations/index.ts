import type {
  NestedKeysStripped,
  SupportedLanguages,
} from '@payloadcms/translations'

import { bnBd, bnIn } from './languages/bn'
import { en } from './languages/en'
import { es } from './languages/es'
import { fr } from './languages/fr'
import type { PluginDefaultTranslationsObject } from './types'

/**
 * The `content` namespace by Payload's language code, as
 * Payload's plugins keep theirs: Bengali under both of its codes, Hindi outside
 * until Payload's panel has it (`languages/hi.ts`). The plugin merges it for
 * the languages the site enabled.
 */
export const translations = {
  'bn-BD': bnBd,
  'bn-IN': bnIn,
  en,
  es,
  fr,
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
