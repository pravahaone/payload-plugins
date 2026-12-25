import { searchPlugin } from '@payloadcms/plugin-search'
import type { CollectionConfig, Endpoint, Plugin } from 'payload'

import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { canReindexSearch } from '../access'
import { restrictAuthorshipToStaff } from '../authorship'
import { getContentOptions } from '../options'
import { canReadSearchIndex } from '../search/access'
import { assertDefaultLocale } from '../search/assert-default-locale'
import { searchFields } from '../search/field-overrides'
import { getSearchableRegistrations } from '../search/registry'
import { reindexEveryLanguage } from '../search/reindex'
import {
  getNamingBeforeDelete,
  SEARCH_SLUG,
  syncSearchRows,
  syncIndexedNamesAfterChange,
  queueNamingSyncOnDelete,
  syncIndexedNamesTask,
} from '../search/sync'
import { tr } from '../translations/labels'

/** Returns the index collection with content's reindex instead of Payload's. */
const withReindex = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: (collection.endpoints || []).map((endpoint): Endpoint =>
    endpoint.path === '/reindex'
      ? { ...endpoint, handler: reindexEveryLanguage }
      : endpoint,
  ),
})

/**
 * The search index plugin, which `/search` and the command palette query,
 * over every collection a plugin registers as searchable. Payload's search
 * plugin gives the index collection, its Reindex button and its delete
 * hook; content writes the rows, in every locale on each save and reindex
 * (`syncEveryLanguage`), since Payload's sync writes only the locale saved.
 * A biography or tag whose name or title changes, or that is deleted,
 * queues a job that syncs the rows copying it (`syncIndexedNamesTask`).
 * A registered collection's documents are created in the site's default
 * language first (`assertDefaultLocale`), since it serves their addresses.
 *
 * A newly registered collection changes the schema: run a migration, then
 * a reindex. With `disabled`, it adds only the index collection and the
 * job: no hook on the indexed collections, and no Reindex button or
 * endpoint.
 */
export const searchIndex: Plugin = async (payloadConfig) => {
  const entries = getSearchableRegistrations(payloadConfig)
  const indexed = new Set(entries.map((entry) => entry.collection))
  const { disabled, slugMap: slugs } = getContentOptions(payloadConfig)
  // The collections whose names and titles an index row holds, each with
  // the field it copies: a byline's biographies and a post's tags.
  const copied = new Map<string, string>([
    [slugs.biographies, 'name'],
    [slugs.tags, 'title'],
  ])
  const config = await searchPlugin({
    collections: entries.map((entry) => entry.collection),
    // The plugin's own sync stands aside for content's.
    skipSync: () => true,

    searchOverrides: {
      // Payload passes `{ defaultFields }`, an object; a bare parameter drops
      // every default field with no type error.
      fields: ({ defaultFields }) => [...defaultFields, ...searchFields(slugs)],

      // The sync hooks write with `overrideAccess`; the reindex endpoint
      // checks `create`, `update` and `delete`, so all three are
      // `reindexSearch`, never `false`. `read` is the source's `access` value
      // on the row, which holds while no draft is synced.
      access: {
        create: canReindexSearch,
        delete: canReindexSearch,
        read: canReadSearchIndex,
        update: canReindexSearch,
      },

      admin: {
        description: tr('content:search.collectionDescription'),
      },
    },
  })({
    ...payloadConfig,
    jobs: {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        syncIndexedNamesTask as never,
      ],
    },
  })
  if (disabled) {
    const index = config.collections!.find(({ slug }) => slug === SEARCH_SLUG)!
    return {
      ...config,
      collections: [
        ...(payloadConfig.collections ?? []),
        restrictAuthorshipToStaff({
          ...index,
          admin: { ...index.admin, components: {} },
          endpoints: [],
        }),
      ],
    }
  }
  return {
    ...config,
    collections: (config.collections || []).map((collection) => {
      if (collection.slug === SEARCH_SLUG) {
        return restrictAuthorshipToStaff(withReindex(collection))
      }
      const own = indexed.has(collection.slug)
      const names = copied.get(collection.slug)
      if (!own && !names) return collection
      const { hooks } = collection
      return {
        ...collection,
        hooks: {
          ...hooks,
          afterChange: [
            ...(hooks?.afterChange || []),
            ...(own ? [syncSearchRows] : []),
            ...(names ? [syncIndexedNamesAfterChange(names)] : []),
          ],
          ...(own
            ? {
                beforeOperation: [
                  ...(hooks?.beforeOperation || []),
                  assertDefaultLocale,
                ],
              }
            : {}),
          ...(names
            ? {
                afterDelete: [
                  ...(hooks?.afterDelete || []),
                  queueNamingSyncOnDelete,
                ],
                beforeDelete: [
                  ...(hooks?.beforeDelete || []),
                  getNamingBeforeDelete,
                ],
              }
            : {}),
        },
      }
    }),
  }
}
// Runs after every plugin: it indexes what they registered.
searchIndex.slug = '@pravahaone/payload-content/search'
searchIndex.order = PLUGIN_ORDER.overAll
