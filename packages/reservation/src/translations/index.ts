import type {
  NestedKeysStripped,
  SupportedLanguages,
} from '@payloadcms/translations'

import { en } from './languages/en'
import { es } from './languages/es'
import type { PluginDefaultTranslationsObject } from './types'

/**
 * The `reservation` translation namespace by Payload's language code, as
 * Payload's own plugins keep theirs. The plugin merges it for the languages the
 * config enables; a new language is a file in `languages/` and a line here.
 */
export const translations = {
  en,
  es,
} satisfies SupportedLanguages<PluginDefaultTranslationsObject>

/** The namespace's strings, for an admin component's `useTranslation`. */
export type ReservationTranslations = PluginDefaultTranslationsObject

/** A key of the namespace as `t()` takes it: `reservation:…`. */
export type ReservationTranslationKeys =
  NestedKeysStripped<ReservationTranslations>
