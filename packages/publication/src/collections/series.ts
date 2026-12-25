import type { CollectionConfig } from 'payload'

import { slugifyValue } from '@pravahaone/shared/payload'

import { anyone, canManagePublications } from '../access'
import { SERIES_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * The `series` collection: a feature that runs across publications. An
 * entry names its series and its part number; `getSeriesParts` reads the
 * parts in order, for the app's series page at `<basePath>/series/<slug>`.
 * A series is public; each of its entries keeps its own read access.
 */
export const series: CollectionConfig = {
  slug: SERIES_SLUG,
  access: {
    create: canManagePublications,
    delete: canManagePublications,
    read: anyone,
    update: canManagePublications,
  },
  admin: {
    defaultColumns: ['title', 'slug', 'updatedAt'],
    description: tr('publication:series.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'title',
  },
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'title' },
    {
      name: 'description',
      type: 'richText',
      localized: true,
    },
  ],
  versions: false,
}
