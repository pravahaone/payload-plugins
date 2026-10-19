import { defineOptionsStore } from '@pravahaone/shared/payload'

import type { TranslationProvider } from './provider/types'

/** What a collection tells this plugin; every localized text field is translated, found when the job runs (`derive.ts`). */
type TranslatableCollection = {
  /** Queue only on publish, for collections with drafts. */
  requiresPublished?: boolean
  /** `false` keeps the sync tracking and stale badge but translates nothing, for legal text a machine must not reword. */
  translate?: boolean
}

/** What a global tells this plugin; `translate: false` keeps the sync tracking alone, as a collection's does. */
type TranslatableGlobal = {
  translate?: boolean
}

/**
 * What the installer tells the plugin, once. The vendor
 * adapter carries its own keys; the plugin reads no environment.
 */
export type TranslateOptions = {
  collections?: Record<string, TranslatableCollection>
  globals?: Record<string, TranslatableGlobal>
  /** `googleCloudTranslate({ projectId, credentials })` or a site's own; with none, sync is tracked and no job queued. */
  provider?: TranslationProvider
}

/** Every option with its default applied. */
export type ResolvedTranslateOptions = {
  collections: Record<string, TranslatableCollection>
  globals: Record<string, TranslatableGlobal>
  provider: TranslationProvider | undefined
}

/** The options as the plugin uses them: each with its default. */
export const resolveTranslateOptions = (
  options: TranslateOptions = {},
): ResolvedTranslateOptions => ({
  collections: options.collections ?? {},
  globals: options.globals ?? {},
  provider: options.provider,
})

const KEY = 'pravaha.translate'

/** The resolved options, kept on the config for the job's `req` or a hook's, never a process global. */
export const translateOptionsStore =
  defineOptionsStore<ResolvedTranslateOptions>(KEY, () =>
    resolveTranslateOptions(),
  )

/** The plugin's options as it resolved them; the defaults where it has not run. */
export const translateOptions = translateOptionsStore.read
