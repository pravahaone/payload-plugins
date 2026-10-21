import { searchPlugin } from '@payloadcms/plugin-search'
import type { CollectionConfig, Endpoint, Plugin } from 'payload'

import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { canSearchIndex } from '../access'
import { contentSlugsOf } from '../options'
import { readsSearchIndex } from '../search/access'
import { searchFields } from '../search/field-overrides'
import { searchableOf } from '../search/registry'
import { reindexEveryLanguage } from '../search/reindex'
import { SEARCH_SLUG, syncAfterChange } from '../search/sync'
import { tr } from '../translations/labels'

/** The index's Reindex, content's in place of the plugin's. */
const withReindex = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: (collection.endpoints || []).map((endpoint): Endpoint =>
    endpoint.path === '/reindex'
      ? { ...endpoint, handler: reindexEveryLanguage }
      : endpoint,
  ),
})

/**
 * The search index `/search` and the command palette query, over every
 * collection a module registers as searchable. The plugin gives the index's
 * collection, its Reindex button and its delete hook; content writes the
 * rows, every language on each save and on a reindex (`syncEveryLanguage`),
 * since the plugin's sync writes only the language saved and its reindex
 * only what is published in the default one. A newly registered
 * collection is a schema change: a migration, then a reindex from the admin
 * button.
 */
export const searchIndex: Plugin = async (payloadConfig) => {
  const entries = searchableOf(payloadConfig)
  const indexed = new Set(entries.map((entry) => entry.collection))
  const config = await searchPlugin({
    collections: entries.map((entry) => entry.collection),
    // The plugin's own sync stands aside for content's.
    skipSync: () => true,

    searchOverrides: {
      // Payload passes `{ defaultFields }`, an object; a bare parameter drops
      // every default field with no type error.
      fields: ({ defaultFields }) => [
        ...defaultFields,
        ...searchFields(contentSlugsOf(payloadConfig)),
      ],

      // The sync hooks write with access overridden; the reindex endpoint
      // checks `update`, `delete` and a named `create` for whoever presses
      // it, so all three are `content.reindexSearch`, never `false`. `read` is
      // the source's wall on the row, sound while no draft is synced.
      access: {
        create: canSearchIndex,
        delete: canSearchIndex,
        read: readsSearchIndex,
        update: canSearchIndex,
      },

      admin: {
        description: tr('content:search.collectionDescription'),
      },
    },
  })(payloadConfig)
  return {
    ...config,
    collections: (config.collections || []).map((collection) => {
      if (collection.slug === SEARCH_SLUG) return withReindex(collection)
      if (!indexed.has(collection.slug)) return collection
      return {
        ...collection,
        hooks: {
          ...collection.hooks,
          afterChange: [
            ...(collection.hooks?.afterChange || []),
            syncAfterChange,
          ],
        },
      }
    }),
  }
}
// Runs after every plugin: it indexes what they registered.
searchIndex.slug = '@pravahaone/payload-content/search'
searchIndex.order = PLUGIN_ORDER.overAll
