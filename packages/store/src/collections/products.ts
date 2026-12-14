import { lexicalEditor } from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { metaGroup } from '@pravahaone/payload-fields/seo'
import { revalidateAddressed } from '@pravahaone/shared/payload'

import { compareAtPriceField } from '../fields/compare-at-price'
import {
  inventoryByLocationField,
  trackStockField,
} from '../fields/inventory-by-location'
import { productIdentifiersField } from '../fields/product-identifiers'
import { productImagesField } from '../fields/product-images'
import { scanCodeFields } from '../fields/scan-code'
import { skuField } from '../fields/sku'
import { weightField } from '../fields/weight'
import { withWholePrices } from '../fields/whole-prices'
import { keepSoldCounts } from '../hooks/stock'
import { STORE_SEGMENT } from '../lib/routes'
import { storeOptions, type ResolvedStoreOptions } from '../options'
import {
  CATEGORIES_SLUG,
  PRODUCT_COLLECTIONS_SLUG,
  PRODUCTS_SLUG,
} from '../slugs'
import { tr } from '../translations/labels'

/**
 * A published product's page in every language, purged after a change or
 * a delete, and its old page when it unpublishes or its slug changes: a
 * stale price or description on a commerce page is a correctness problem.
 * The catalog itself is time-based, as the posts archive is.
 */
const revalidateProduct = revalidateAddressed<{
  _status?: null | string
  id: number | string
  slug?: null | string
}>({
  pathOf: (product) =>
    product.slug ? productPagePath(product.slug) : undefined,
  revalidate: (req) => storeOptions(req.payload).revalidate,
})

/** A product's page, without the locale prefix. */
export const productPagePath = (slug: string): string =>
  `/${STORE_SEGMENT}/products/${slug}`

/** A collection override in the ecommerce plugin's shape: the plugin's collection in, the module's out. */
export type EcommerceOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig

/**
 * The plugin's products collection carries only prices, the variants join
 * and a flat stock count; everything a customer sees is the module's. The
 * flat `inventory` is replaced by per-location stock, on a product only
 * while it does not use variants, the plugin's own condition for the
 * field it replaces; a site without locations keeps no count (`places`). Every product weighs something, which prices its
 * shipping. A product has a public page, so it carries the content
 * module's meta group, and its page is revalidated as a post's is.
 */
export const productsOverride =
  ({
    places,
    seo,
    slugs,
    weightUnit,
  }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    // Stated, not inherited: a collection says whether it keeps versions.
    // The value is the plugin's own, so the schema does not move.
    versions: { drafts: { autosave: true } },
    admin: {
      ...defaultCollection.admin,
      useAsTitle: 'title',
    },
    fields: [
      {
        name: 'title',
        type: 'text',
        // The catalog searches it.
        index: true,
        required: true,
        localized: true,
      },
      { name: 'slug', type: 'slug', useAsSlug: 'title' },
      skuField(),
      {
        name: 'description',
        type: 'richText',
        localized: true,
        // A paragraph or two, not a page layout: the root features only.
        editor: lexicalEditor({
          features: ({ rootFeatures }) => [...rootFeatures],
        }),
      },
      productImagesField(slugs.media),
      {
        name: 'categories',
        type: 'relationship',
        relationTo: CATEGORIES_SLUG,
        hasMany: true,
        admin: {
          description: tr('store:products.categoriesDescription'),
        },
      },
      {
        name: 'collections',
        type: 'relationship',
        relationTo: PRODUCT_COLLECTIONS_SLUG,
        hasMany: true,
        admin: {
          description: tr('store:products.collectionsDescription'),
        },
      },
      productIdentifiersField(),
      ...scanCodeFields(),
      weightField({ required: true, unit: weightUnit }),
      {
        name: 'taxClass',
        type: 'text',
        admin: { description: tr('store:products.taxClassDescription') },
      },
      {
        name: 'isBundle',
        type: 'checkbox',
        defaultValue: false,
        label: tr('store:products.isBundle'),
        admin: {
          description: tr('store:products.isBundleDescription'),
        },
      },
      {
        name: 'bundleItems',
        type: 'array',
        labels: {
          singular: tr('store:products.bundleItem'),
          plural: tr('store:products.bundleItems'),
        },
        admin: {
          condition: (data) => Boolean(data?.isBundle),
          description: tr('store:products.bundleItemsDescription'),
        },
        fields: [
          {
            name: 'product',
            type: 'relationship',
            relationTo: PRODUCTS_SLUG,
            required: true,
            // A bundle may not contain itself; a bundle of bundles is allowed.
            filterOptions: ({ id }) => (id ? { id: { not_equals: id } } : true),
          },
          {
            name: 'quantity',
            type: 'number',
            required: true,
            defaultValue: 1,
            min: 1,
          },
        ],
      },
      ...(places
        ? [
            trackStockField({
              condition: ({ enableVariants }) => !enableVariants,
            }),
            inventoryByLocationField({
              condition: ({ enableVariants }) => !enableVariants,
            }),
          ]
        : []),
      // The ecommerce plugin's own fields (the variants join and the prices)
      // follow this plugin's in the admin form.
      ...withWholePrices(
        defaultCollection.fields.filter(
          (field) => !(fieldAffectsData(field) && field.name === 'inventory'),
        ),
      ),
      compareAtPriceField(),
      ...(seo ? [metaGroup({ media: slugs.media })] : []),
    ],
    hooks: {
      ...defaultCollection.hooks,
      beforeChange: [
        ...(defaultCollection.hooks?.beforeChange ?? []),
        ...(places ? [keepSoldCounts] : []),
        revalidateProduct.beforeChange,
      ],
      afterChange: [
        ...(defaultCollection.hooks?.afterChange ?? []),
        revalidateProduct.afterChange,
      ],
      afterDelete: [
        ...(defaultCollection.hooks?.afterDelete ?? []),
        revalidateProduct.afterDelete,
      ],
    },
  })
