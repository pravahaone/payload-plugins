import { definePlugin, type Config } from 'payload'

import {
  mergeTranslations,
  PLUGIN_ORDER,
  warnWithoutTransactions,
} from '@pravahaone/shared/payload'

import { autoTranslateContentTask } from './auto-translate-task'
import {
  queueAutoTranslate,
  queueAutoTranslateGlobal,
  setTranslationTimestamps,
} from './hooks'
import {
  resolveTranslateOptions,
  translateOptionsStore,
  type ResolvedTranslateOptions,
  type TranslateOptions,
} from './options'
import { refreshTranslationEndpoint } from './refresh-translation'
import { translationStatusFields } from './translation-status-fields'
import { translations } from './translations'
import { warnOfUnknownSourceLocales } from './warn-of-unknown-source-locales'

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
 * from the locale the document was written in, for those not marked
 * `translate: false`.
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
    const { disabled = false } = options
    const resolved = resolveTranslateOptions(options)
    // Disabled, it translates nothing: the job and a plugin that asks find
    // no provider.
    const used = disabled ? { ...resolved, provider: undefined } : resolved
    translateOptionsStore.remember(payloadConfig, used)
    mergeTranslations(payloadConfig, translations)
    installSchema(payloadConfig, used, disabled)
    // A disabled plugin still adds its fields and its task, so the database
    // schema stays the same, as in Payload's plugin template.
    if (disabled) return payloadConfig
    installTracking(payloadConfig, used)
    // A translation job locks its document's row, which needs a transaction.
    const { onInit } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await onInit?.(payload)
      await warnWithoutTransactions(payload, 'translate')
      await warnOfUnknownSourceLocales(payload, used)
    }
    return payloadConfig
  },
})

/**
 * Adds the fields to every collection and global named, and registers the
 * job. The task is registered whatever the options, since its slug is part
 * of the jobs collection's schema and a schema must not follow the
 * environment; without a provider the job does nothing.
 */
const installSchema = (
  payloadConfig: Config,
  { collections, globals, provider }: ResolvedTranslateOptions,
  disabled: boolean,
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
  const fieldsFor = (translate: boolean | undefined) =>
    translationStatusFields({
      disabled,
      refresh: Boolean(provider) && translate !== false,
    })
  payloadConfig.collections = payloadConfig.collections?.map((collection) => {
    const tracked = collections[collection.slug]
    if (!tracked) return collection
    return {
      ...collection,
      fields: [...collection.fields, ...fieldsFor(tracked.translate)],
    }
  })
  payloadConfig.globals = payloadConfig.globals?.map((global) => {
    const tracked = globals[global.slug]
    if (!tracked) return global
    return {
      ...global,
      fields: [...global.fields, ...fieldsFor(tracked.translate)],
    }
  })

  payloadConfig.jobs = {
    ...payloadConfig.jobs,
    tasks: [
      ...(payloadConfig.jobs?.tasks ?? []),
      autoTranslateContentTask({ provider }),
    ],
  }
}

/**
 * Adds the hooks to every collection and global named, and the endpoint.
 * What follows the provider is the queueing: without one the documents are
 * kept in sync and nothing is queued, since a job with nobody to translate
 * would only fail.
 */
const installTracking = (
  payloadConfig: Config,
  { collections, globals, provider }: ResolvedTranslateOptions,
): void => {
  // Each tracked document takes the sync hook, and where a provider
  // translates, the queueing after a change.
  payloadConfig.collections = payloadConfig.collections?.map((collection) => {
    const tracked = collections[collection.slug]
    if (!tracked) return collection
    const translated = Boolean(provider) && tracked.translate !== false
    return {
      ...collection,
      hooks: {
        ...collection.hooks,
        beforeChange: [
          ...(collection.hooks?.beforeChange ?? []),
          setTranslationTimestamps,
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
      hooks: {
        ...global.hooks,
        beforeChange: [
          ...(global.hooks?.beforeChange ?? []),
          setTranslationTimestamps,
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
}
