import type { CollectionConfig } from 'payload'

import { slugifyValue } from '@pravahaone/shared/payload'

import { anyone, canAddTags, canManageTags } from '../access'
import type { ContentSlugMap } from '../slugs'

/**
 * Builds the tags collection: the tree of tags posts are filed under,
 * nested by Payload's `hierarchy` (`parent` names a tag's parent, and its
 * own `slug` gives the path segments). No breadcrumbs are stored;
 * `_h_slugPath` and `_h_titlePath` are computed on read. Payload's `tags`
 * preset gives the same tree with a fixed English label; this one takes
 * the app's slug.
 */
export const createTagsCollection = (
  slugs: ContentSlugMap,
): CollectionConfig => ({
  slug: slugs.tags,
  hierarchy: { parentFieldName: 'parent', slugField: 'slug' },
  access: {
    // Authors may add a tag while writing; changing or deleting one is
    // `manageTags`', since a deleted tag affects every post using it.
    create: canAddTags,
    delete: canManageTags,
    read: anyone,
    update: canManageTags,
  },
  admin: { useAsTitle: 'title' },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
      localized: true,
    },
    { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'title' },
  ],
  versions: false,
})
