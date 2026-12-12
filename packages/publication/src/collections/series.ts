import type { CollectionConfig } from 'payload'

import { anyone, canPublications } from '../access'
import { SERIES_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * A recurring feature that crosses issues: the third axis beside the
 * publication and its entries. An entry names its series and its part
 * number; `readSeriesParts` reads the parts in order across every
 * publication they appear in, for the app's series page at
 * `<basePath>/series/<slug>`. The series itself is public: what it lists
 * is walled by each entry's own access.
 */
export const series: CollectionConfig = {
  slug: SERIES_SLUG,
  access: {
    create: canPublications,
    delete: canPublications,
    read: anyone,
    update: canPublications,
  },
  admin: {
    defaultColumns: ['title', 'slug', 'updatedAt'],
    description: tr('publication:series.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'title',
  },
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
    {
      name: 'description',
      type: 'richText',
      localized: true,
    },
  ],
  versions: false,
}
