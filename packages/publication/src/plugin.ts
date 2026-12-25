import { definePlugin, type Config } from 'payload'

import { restrictAuthorshipToStaff } from '@pravahaone/payload-content'
import { getContentOptions } from '@pravahaone/payload-content/registration'
import {
  registerListable,
  registerReaderLinks,
  registerSearchable,
  registerSearchAccess,
} from '@pravahaone/payload-content/registries'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertCollectionsPresent,
  assertPermissionsGiven,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import { getPassedAccessValues } from './access'
import { createPublicationEntriesCollection } from './collections/create-publication-entries-collection'
import { createPublicationFilesCollection } from './collections/create-publication-files-collection'
import { createPublicationsCollection } from './collections/create-publications-collection'
import { series } from './collections/series'
import { generateEpubTask } from './jobs/generate-epub'
import {
  DEFAULT_BASE_PATH,
  publicationOptionsStore,
  resolvePublicationOptions,
  type PublicationOptions,
  type ResolvedPublicationOptions,
} from './options'
import { PUBLICATION_PERMISSIONS } from './roles'
import { publicationListable, publicationSearchable } from './search'
import { resolvePublicationLinks } from './server/resolve-publication-links'
import { translations } from './translations'

/** The slug the plugin registers under, by which the app finds it. */
const PUBLICATION_PLUGIN_SLUG = '@pravahaone/payload-publication'

declare module 'payload' {
  interface RegisteredPlugins {
    [PUBLICATION_PLUGIN_SLUG]: PublicationOptions
  }
}

/**
 * Adds long-form publications to a Payload app: periodicals, and the kinds
 * the app names, as trees of entries read on the web, with series across
 * publications, read access set per publication, and an ePub generated when
 * a publication or one of its entries is published.
 *
 * Runs after the content plugin, whose tree helpers, media, biographies and
 * meta tab its collections use, and before the search index and translate
 * plugins, which read what it registers (`PLUGIN_ORDER.onContent`). Throws
 * at start-up when `access` lacks a permission or a collection of `slugMap`
 * is not in the config.
 *
 * @example
 * ```ts
 * plugins: [
 *   ...content({ ... }),
 *   publicationPlugin({
 *     access: {
 *       deletePublicationFiles: ({ req }) => req.user?.role === 'admin',
 *       managePublicationFiles: ({ req }) => req.user?.role === 'admin',
 *       managePublications: ({ req }) => req.user?.role === 'admin',
 *       readRestrictedPublications: ({ req }) => Boolean(req.user),
 *     },
 *   }),
 *   searchIndex,
 * ]
 * ```
 */
export const publicationPlugin = definePlugin<PublicationOptions>({
  slug: PUBLICATION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onContent,
  plugin: async ({ config: payloadConfig, options }) => {
    assertPermissionsGiven(
      'publication',
      PUBLICATION_PERMISSIONS,
      options.access,
    )
    const resolved = resolvePublicationOptions(options)
    publicationOptionsStore.remember(payloadConfig, resolved)
    // Printed names alone point at no biography.
    const linked = Object.values(resolved.byline).some((m) => m !== 'printed')
    const { biographies, ...needed } = resolved.slugMap
    assertCollectionsPresent('publication', payloadConfig, {
      ...needed,
      ...(linked ? { biographies } : {}),
    })
    // The admin panel's strings, under the `publication` namespace; the
    // app's own values win over them.
    mergeTranslations(payloadConfig, translations)

    const own = [
      await applyCollectionOverride(
        'publication',
        createPublicationsCollection(resolved),
        resolved.overrides.publications,
      ),
      await applyCollectionOverride(
        'publication',
        createPublicationEntriesCollection(
          resolved,
          getContentOptions(payloadConfig).footnotes,
        ),
        resolved.overrides.entries,
      ),
      await applyCollectionOverride(
        'publication',
        series,
        resolved.overrides.series,
      ),
      await applyCollectionOverride(
        'publication',
        createPublicationFilesCollection(resolved),
        resolved.overrides.files,
      ),
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...own.map((config) => restrictAuthorshipToStaff(config)),
    ]
    // Registered when `disabled` too, since its slug is a value of the jobs
    // table's enum; `getEpubLocales` then gives it nothing to do.
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [...(payloadConfig.jobs?.tasks ?? []), generateEpubTask as never],
    }

    registerWithContent(payloadConfig, resolved)
    return payloadConfig
  },
})

/** Registers the plugin's collections with the content plugin's registries. */
const registerWithContent = (
  payloadConfig: Config,
  { basePath }: ResolvedPublicationOptions,
) => {
  registerSearchable(payloadConfig, publicationSearchable(basePath))
  registerListable(payloadConfig, publicationListable(basePath))
  // A search result is shown to a reader who may read its `access` value.
  registerSearchAccess(payloadConfig, getPassedAccessValues)
  // A link from a page or a post to an entry or a publication gets its path.
  registerReaderLinks(payloadConfig, resolvePublicationLinks)
}

/**
 * The paths of the plugin's reader pages with the default `basePath`; the
 * app mounts its pages there.
 */
export const PUBLICATION_PATHS = [DEFAULT_BASE_PATH] as const
