import type { CollectionConfig } from 'payload'

import { anyone, canCatalog } from '../access/predicates'
import type { ResolvedStoreOptions } from '../options'
import { PRODUCT_COLLECTIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * A flat, curated merchandising group, the sense a storefront's
 * "collection" has: "Gift Ideas", "New this season". Neither
 * of the store's other groupings: `categories` is a nested taxonomy, and a bundle is one purchasable product made of others.
 * A product may belong to several at once, there is no hierarchy, and
 * membership is curated by hand, never by rule.
 */
export const productCollections = ({
  slugs,
}: ResolvedStoreOptions): CollectionConfig => ({
  slug: PRODUCT_COLLECTIONS_SLUG,
  access: {
    // The catalog's, not the content module's editors'.
    create: canCatalog,
    delete: canCatalog,
    read: anyone,
    update: canCatalog,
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
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
  ],
  versions: false,
})
