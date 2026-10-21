import type { CollectionConfig } from 'payload'

import { anyone, canAddTags, canTags } from '../access'
import type { ContentSlugs } from '../slugs'

/**
 * The blog-side taxonomy: content authors' own hierarchical tag tree for
 * Posts, distinct from any commerce category tree.
 *
 * Nesting comes from Payload's native `hierarchy` field type.
 * `parentFieldName: 'parent'` is the relationship a tag uses to name its
 * parent; `slugField: 'slug'` reuses this collection's own slug field for
 * path segments instead of re-slugifying `title`. No breadcrumbs array is
 * stored; `_h_slugPath`/`_h_titlePath` are computed on read if a breadcrumb
 * trail is ever needed.
 *
 * Payload's `tags` preset resolves to this same hierarchy with a fixed
 * English label, where this one follows the slug a site chose.
 */
export const tags = (slugs: ContentSlugs): CollectionConfig => ({
  slug: slugs.tags,
  hierarchy: {
    parentFieldName: 'parent',
    slugField: 'slug',
  },
  access: {
    // Authors may add a tag while writing, but reshaping or deleting the
    // shared taxonomy is an editor's job - a deleted tag affects every
    // post using it.
    create: canAddTags,
    delete: canTags,
    read: anyone,
    update: canTags,
  },
  admin: {
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
      localized: true,
    },
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
  ],
  versions: false,
})
