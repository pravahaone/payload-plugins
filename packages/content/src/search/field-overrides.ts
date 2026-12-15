import type { Field } from 'payload'

import { getSlug, type ContentSlugMap } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Returns the search index's fields beyond the search plugin's own `title`,
 * `priority` and `doc`. Each text field is `localized`, since the sync
 * writes once per locale and an unlocalized column keeps whichever locale
 * synced last; the slug, `access` and the author names are one value in
 * every locale.
 */
export const searchFields = (slugs: ContentSlugMap): Field[] => [
  {
    name: 'slug',
    type: 'text',
    admin: { readOnly: true },
    index: true,
  },

  {
    name: 'access',
    type: 'text',
    admin: {
      description: tr('content:search.wallDescription'),
      readOnly: true,
    },
    // `canReadSearchIndex` filters on it, so a document is found only by a
    // reader who passes its `access`.
    index: true,
  },

  {
    name: 'bodyText',
    type: 'textarea',
    admin: {
      description: tr('content:search.bodyDescription'),
      readOnly: true,
    },
    // A `textarea`, so the panel shows it legibly. No btree index: a leading
    // wildcard cannot use one, and Payload cannot declare a trigram GIN index.
    label: tr('content:search.body'),
    localized: true,
  },

  {
    name: 'meta',
    type: 'group',
    admin: { readOnly: true },
    fields: [
      { name: 'title', type: 'text', label: tr('content:search.title') },
      {
        name: 'description',
        type: 'text',
        label: tr('content:search.description'),
      },
      {
        name: 'image',
        type: 'upload',
        label: tr('content:search.image'),
        relationTo: getSlug(slugs, 'media'),
      },
    ],
    label: tr('content:tabs.meta'),
    // Every leaf, `meta.image` included, since plugin-seo localizes its image.
    localized: true,
  },

  {
    name: 'tags',
    type: 'array',
    admin: { readOnly: true },
    fields: [
      { name: 'relationTo', type: 'text' },
      // Not `id`: that is the array row's own column, and two documents
      // sharing a tag would collide on it.
      { name: 'tagId', type: 'text' },
      { name: 'title', type: 'text' },
    ],
    label: tr('content:search.tags'),
    // A flattened copy of the related tags, localized as their titles are.
    localized: true,
  },

  {
    name: 'authorNames',
    type: 'text',
    admin: {
      description: tr('content:search.authorsDescription'),
      readOnly: true,
    },
    // The byline's names, flattened so a post is found by who wrote it, which
    // a `where` cannot reach through the relationship.
    label: tr('content:search.authors'),
  },
]
