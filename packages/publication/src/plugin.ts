import { definePlugin, type Config } from 'payload'

import {
  registerListable,
  registerSearchable,
  registerSearchAccess,
} from '@pravahaone/payload-content/registries'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  requirePermissions,
} from '@pravahaone/shared/payload'

import { accessValuesOf } from './access'
import { entries } from './collections/entries'
import { files } from './collections/files'
import { publications } from './collections/publications'
import { series } from './collections/series'
import { generateEpubTask } from './jobs/generate-epub'
import {
  DEFAULT_BASE_PATH,
  publicationOptionsStore,
  resolvePublicationOptions,
  withOverride,
  type PublicationOptions,
  type ResolvedPublicationOptions,
} from './options'
import { PUBLICATION_PERMISSIONS } from './roles'
import { publicationListable, publicationSearchable } from './search'
import { translations } from './translations'

/** The slug the plugin registers under; a site finds it in `plugins`. */
export const PUBLICATION_PLUGIN_SLUG = '@pravahaone/payload-publication'

declare module 'payload' {
  interface RegisteredPlugins {
    [PUBLICATION_PLUGIN_SLUG]: PublicationOptions
  }
}

/**
 * Long-form publications as a Payload plugin in the first-party shape: periodicals, and whatever kinds a site names, as trees of entries read
 * on the web, series across issues, a role-gated wall, and an ePub
 * generated when a publication or one of its entries publishes. It
 * installs the same in any site that brings the collections it names in
 * `slugs` (an upload collection for the cover, an auth collection for the
 * editors, the biographies a byline names), and the content module's tree
 * helpers it is built on, and asks the site for nothing. It writes what the search and the listings may show, and
 * the wall the index reads by, to content's registries, which content
 * completes where it is installed.
 * It runs after the content plugin, whose media, biographies and meta tab
 * the collections use, and before the search and translation plugins,
 * which read what it registers (`PLUGIN_ORDER.onContent`).
 */
export const publicationPlugin = definePlugin<PublicationOptions>({
  slug: PUBLICATION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onContent,
  plugin: async ({ config: payloadConfig, options }) => {
    requirePermissions('publication', PUBLICATION_PERMISSIONS, options.access)
    const resolved = resolvePublicationOptions(options)
    publicationOptionsStore.remember(payloadConfig, resolved)
    requireAppCollections(payloadConfig, resolved)
    // The admin panel's strings, under the `publication` namespace; the
    // app's own values win over them.
    mergeTranslations(payloadConfig, translations)

    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      await withOverride(
        publications(resolved),
        resolved.overrides.publications,
      ),
      await withOverride(entries(resolved), resolved.overrides.entries),
      await withOverride(series, resolved.overrides.series),
      await withOverride(files(resolved), resolved.overrides.files),
    ]
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [...(payloadConfig.jobs?.tasks ?? []), generateEpubTask as never],
    }

    registerWithContent(payloadConfig, resolved)
    return payloadConfig
  },
})

/**
 * The collections the plugin's fields point at must already be in the
 * config: a missing one would fail deep in Payload's sanitizing with a
 * message that names no cause, so it is said here, at boot, by name.
 */
const requireAppCollections = (
  payloadConfig: Config,
  { slugs }: ResolvedPublicationOptions,
) => {
  const present = new Set((payloadConfig.collections ?? []).map((c) => c.slug))
  for (const [role, slug] of Object.entries(slugs)) {
    if (present.has(slug)) continue
    throw new Error(
      `publication: the ${role} collection "${slug}" is not in the config. List the plugin after the one that adds it, or name the app's collection in the "slugs.${role}" option.`,
    )
  }
}

/** What the plugin writes to the content module's registries, which content completes where it is installed. */
const registerWithContent = (
  payloadConfig: Config,
  { basePath }: ResolvedPublicationOptions,
) => {
  registerSearchable(payloadConfig, publicationSearchable(basePath))
  registerListable(payloadConfig, publicationListable(basePath))
  // An index row of a walled publication is read by the publication's rule.
  registerSearchAccess(payloadConfig, accessValuesOf)
}

/**
 * The site paths the module's reader occupies with the default `basePath`;
 * the app mounts its pages there. A site that moves them names the path in
 * `basePath`, and the reservation follows it.
 */
export const PUBLICATION_PATHS = [DEFAULT_BASE_PATH] as const
