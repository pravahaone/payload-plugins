import { searchPlugin } from '@payloadcms/plugin-search'
import type { CollectionConfig, Endpoint, Plugin } from 'payload'

import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { canSearchIndex } from '../access'
import { staffOnlyAuthorship } from '../authorship'
import { contentOptions } from '../options'
import { readsSearchIndex } from '../search/access'
import { searchFields } from '../search/field-overrides'
import { searchableOf } from '../search/registry'
import { reindexEveryLanguage } from '../search/reindex'
import {
  rememberNamingBeforeDelete,
  SEARCH_SLUG,
  syncAfterChange,
  syncNamingAfterChange,
  syncNamingAfterDelete,
  syncNamingTask,
} from '../search/sync'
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
 * only what is published in the default one. A biography or tag whose
 * name or title changes, or that is deleted, queues a job that syncs the
 * rows copying it (`syncNamingTask`). A newly registered
 * collection is a schema change: a migration, then a reindex from the admin
 * button. With content's `disabled`, it adds the index's collection and
 * the job alone: no hook on the collections indexed, and no Reindex button
 * or endpoint.
 */
export const searchIndex: Plugin = async (payloadConfig) => {
  const entries = searchableOf(payloadConfig)
  const indexed = new Set(entries.map((entry) => entry.collection))
  const { disabled, slugs } = contentOptions(payloadConfig)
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
  })({
    ...payloadConfig,
    jobs: {
      ...payloadConfig.jobs,
      tasks: [...(payloadConfig.jobs?.tasks ?? []), syncNamingTask as never],
    },
  })
  if (disabled) {
    const index = config.collections!.find(({ slug }) => slug === SEARCH_SLUG)!
    return {
      ...config,
      collections: [
        ...(payloadConfig.collections ?? []),
        staffOnlyAuthorship({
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
        return staffOnlyAuthorship(withReindex(collection))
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
            ...(own ? [syncAfterChange] : []),
            ...(names ? [syncNamingAfterChange(names)] : []),
          ],
          ...(names
            ? {
                afterDelete: [
                  ...(hooks?.afterDelete || []),
                  syncNamingAfterDelete,
                ],
                beforeDelete: [
                  ...(hooks?.beforeDelete || []),
                  rememberNamingBeforeDelete,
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
