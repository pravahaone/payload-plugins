import { definePlugin, type Config } from 'payload'

import { mergeTranslations, PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { translationStatusFields } from './fields'
import {
  queueAutoTranslate,
  queueAutoTranslateGlobal,
  trackTranslationSync,
} from './hooks'
import {
  resolveTranslateOptions,
  translateOptionsStore,
  type ResolvedTranslateOptions,
  type TranslateOptions,
} from './options'
import { refreshTranslationEndpoint } from './refresh'
import { autoTranslateContentTask } from './task'
import { translations } from './translations'

/** The slug the plugin registers under, by which the app finds it. */
export const TRANSLATE_PLUGIN_SLUG = '@pravahaone/payload-translate'

declare module 'payload' {
  interface RegisteredPlugins {
    [TRANSLATE_PLUGIN_SLUG]: TranslateOptions
  }
}

/**
 * Adds machine translation to a Payload app: sync tracking on every
 * collection and global listed in `collections` and `globals`, and, where a
 * provider is given, a job that fills each locale's empty localized fields
 * from the default locale, for those not marked `translate: false`.
 *
 * Runs after every other plugin, wherever it is listed
 * (`PLUGIN_ORDER.overAll`), so the collections it is given exist. Throws at
 * start-up when a listed slug is not in the config.
 *
 * @example
 * ```ts
 * plugins: [
 *   translatePlugin({
 *     collections: { pages: { requiresPublished: true } },
 *     globals: { header: {} },
 *     provider: googleCloudTranslate({ projectId: 'my-project' }),
 *   }),
 * ]
 * ```
 */
export const translatePlugin = definePlugin<TranslateOptions | undefined>({
  slug: TRANSLATE_PLUGIN_SLUG,
  order: PLUGIN_ORDER.overAll,
  plugin: ({ config: payloadConfig, options = {} }) => {
    const resolved = resolveTranslateOptions(options)
    translateOptionsStore.remember(payloadConfig, resolved)
    mergeTranslations(payloadConfig, translations)
    installTracking(payloadConfig, resolved)
    return payloadConfig
  },
})

/**
 * The fields and hooks on every collection and global named, and the job.
 * The task is registered whatever the options, since its slug is part of
 * the jobs collection's schema and a schema must not follow the
 * environment; what follows the provider is the queueing: without one
 * the documents are kept in sync and nothing is queued, since a job with
 * nobody to translate would only fail.
 */
const installTracking = (
  payloadConfig: Config,
  { collections, globals, provider }: ResolvedTranslateOptions,
): void => {
  for (const slug of Object.keys(collections)) {
    if (!payloadConfig.collections?.some((entry) => entry.slug === slug)) {
      throw new Error(
        `translate: no collection with slug "${slug}"; list the plugin that adds it before this one.`,
      )
    }
  }
  for (const slug of Object.keys(globals)) {
    if (!payloadConfig.globals?.some((entry) => entry.slug === slug)) {
      throw new Error(
        `translate: no global with slug "${slug}"; list the plugin that adds it before this one.`,
      )
    }
  }
  // Each tracked document takes the status fields and the sync hook, and
  // where a provider translates, the queueing after a change.
  payloadConfig.collections = payloadConfig.collections?.map((collection) => {
    const tracked = collections[collection.slug]
    if (!tracked) return collection
    const translated = Boolean(provider) && tracked.translate !== false
    return {
      ...collection,
      fields: [
        ...collection.fields,
        ...translationStatusFields({ refresh: translated }),
      ],
      hooks: {
        ...collection.hooks,
        beforeChange: [
          ...(collection.hooks?.beforeChange ?? []),
          trackTranslationSync,
        ],
        afterChange: [
          ...(collection.hooks?.afterChange ?? []),
          ...(translated
            ? [
                queueAutoTranslate({
                  collection: collection.slug,
                  requiresPublished: tracked.requiresPublished,
                }),
              ]
            : []),
        ],
      },
    }
  })
  payloadConfig.globals = payloadConfig.globals?.map((global) => {
    const tracked = globals[global.slug]
    if (!tracked) return global
    const translated = Boolean(provider) && tracked.translate !== false
    return {
      ...global,
      fields: [
        ...global.fields,
        ...translationStatusFields({ refresh: translated }),
      ],
      hooks: {
        ...global.hooks,
        beforeChange: [
          ...(global.hooks?.beforeChange ?? []),
          trackTranslationSync,
        ],
        afterChange: [
          ...(global.hooks?.afterChange ?? []),
          ...(translated
            ? [queueAutoTranslateGlobal({ global: global.slug })]
            : []),
        ],
      },
    }
  })

  // The editor's request for a new translation, where there is a provider.
  if (provider) {
    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      refreshTranslationEndpoint,
    ]
  }

  payloadConfig.jobs = {
    ...payloadConfig.jobs,
    tasks: [
      ...(payloadConfig.jobs?.tasks ?? []),
      autoTranslateContentTask({ provider }),
    ],
  }
}
