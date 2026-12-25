import type { CollectionConfig } from 'payload'

import { slugifyValue } from '@pravahaone/shared/payload'

import { anyone, canManageProducts } from '../access/predicates'
import { CATEGORIES_SLUG } from '../slugs'
import { groupLabel } from '../translations/labels'

/**
 * The `categories` collection: a nested tree of categories the catalog is
 * sorted into. A flat, hand-picked group of products is a product collection
 * instead.
 *
 * Nesting is Payload's `hierarchy`: `parent` is the relationship to the
 * parent category, and each category's `slug` is its path segment.
 */
export const categories: CollectionConfig = {
  slug: CATEGORIES_SLUG,
  hierarchy: {
    parentFieldName: 'parent',
    slugField: 'slug',
  },
  access: {
    create: canManageProducts,
    delete: canManageProducts,
    read: anyone,
    update: canManageProducts,
  },
  admin: {
    group: groupLabel,
    useAsTitle: 'title',
  },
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
}
