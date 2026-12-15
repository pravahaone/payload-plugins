import { defineOptionsStore } from '@pravahaone/shared/payload'

import type { TranslationProvider } from './provider/types'

/**
 * A collection's entry in `collections`. The job translates every localized
 * text field, read from the field config when it runs.
 */
type TranslatableCollection = {
  /**
   * Whether the job is queued only when a document is published, for a
   * collection with drafts.
   * @default false
   */
  requiresPublished?: boolean
  /**
   * Whether the job translates the collection. `false` keeps the sync
   * tracking and the stale badge, for legal text a machine must not reword.
   * @default true
   */
  translate?: boolean
}

/** A global's entry in `globals`. */
type TranslatableGlobal = {
  /**
   * Whether the job translates the global. `false` keeps the sync tracking
   * alone.
   * @default true
   */
  translate?: boolean
}

/**
 * The plugin's options. The provider carries its own keys; the plugin reads
 * nothing from the environment.
 */
export type TranslateOptions = {
  /**
   * The collections to keep in sync and translate, by slug; each must be in
   * the config.
   * @default {}
   */
  collections?: Record<string, TranslatableCollection>
  /**
   * Whether the plugin adds its fields and its job alone, so the database
   * schema stays the same, and nothing that runs: no hook, endpoint or
   * start-up check, no badge or button, and the job does nothing. A save
   * made while the plugin is disabled stamps no date, so it is not flagged
   * once the plugin is enabled again.
   * @default false
   */
  disabled?: boolean
  /**
   * The globals to keep in sync and translate, by slug; each must be in the
   * config.
   * @default {}
   */
  globals?: Record<string, TranslatableGlobal>
  /**
   * The translation service, such as `googleCloudTranslate({ projectId,
   * credentials })`, or the app's own. Without one, sync is tracked and no
   * job is queued.
   */
  provider?: TranslationProvider
}

/** Every option with its default applied. */
export type ResolvedTranslateOptions = {
  collections: Record<string, TranslatableCollection>
  globals: Record<string, TranslatableGlobal>
  provider: TranslationProvider | undefined
}

/** Returns the options with each default applied. */
export const resolveTranslateOptions = (
  options: TranslateOptions = {},
): ResolvedTranslateOptions => ({
  collections: options.collections ?? {},
  globals: options.globals ?? {},
  provider: options.provider,
})

const KEY = 'pravaha.translate'

/**
 * The resolved options, kept on the config for the job's `req` or a hook's,
 * never on a process global.
 */
export const translateOptionsStore =
  defineOptionsStore<ResolvedTranslateOptions>(KEY, () =>
    resolveTranslateOptions(),
  )

/**
 * Returns the plugin's resolved options from the config or Payload, or the
 * defaults where the plugin is not installed.
 */
export const getTranslateOptions = translateOptionsStore.read
