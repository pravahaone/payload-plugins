import type { CollectionConfig } from 'payload'

import { slugifyValue } from '@pravahaone/shared/payload'

import { anyone, canManageProducts } from '../access/predicates'
import type { ResolvedStoreOptions } from '../options'
import { PRODUCT_COLLECTIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * The `product-collections` collection: flat, hand-picked groups of products
 * for merchandising, such as "Gift Ideas" or "New this season". A product may
 * be in several; there is no nesting, and membership is set by hand on the
 * product, never by rule.
 */
export const createProductCollectionsCollection = ({
  slugMap: slugs,
}: ResolvedStoreOptions): CollectionConfig => ({
  slug: PRODUCT_COLLECTIONS_SLUG,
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
    {
      name: 'description',
      type: 'textarea',
      localized: true,
      admin: {
        description: tr('store:productCollections.descriptionDescription'),
      },
    },
    {
      name: 'image',
      type: 'upload',
      relationTo: slugs.media,
      admin: {
        description: tr('store:productCollections.heroImageDescription'),
      },
    },
    { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'title' },
  ],
  versions: false,
})
