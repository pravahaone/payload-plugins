import { lexicalEditor } from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { metaGroup } from '@pravahaone/payload-fields/seo'
import { revalidateAddressed, slugifyValue } from '@pravahaone/shared/payload'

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
import { addWholePriceValidation } from '../fields/whole-prices'
import { setStockFromStored } from '../hooks/stock'
import { STORE_SEGMENT } from '../lib/routes'
import { getStoreOptions, type ResolvedStoreOptions } from '../options'
import {
  CATEGORIES_SLUG,
  PRODUCT_COLLECTIONS_SLUG,
  PRODUCTS_SLUG,
} from '../slugs'
import { tr } from '../translations/labels'

/**
 * The hooks that revalidate a published product's page in every language
 * after a change or a delete, and its old page when it is unpublished or its
 * slug changes, since a stale price or description is wrong, not just old.
 * The catalog page is not revalidated here; it refreshes by time.
 */
const revalidateProduct = revalidateAddressed<{
  _status?: null | string
  id: number | string
  slug?: null | string
}>({
  pathOf: (product) =>
    product.slug ? buildProductPagePath(product.slug) : undefined,
  revalidate: (req) => getStoreOptions(req.payload).revalidate,
})

/** Returns the path of a product's page, without the locale prefix. */
export const buildProductPagePath = (slug: string): string =>
  `/${STORE_SEGMENT}/products/${slug}`

/**
 * A collection override in the ecommerce plugin's shape, which takes its
 * collection and returns this plugin's.
 */
export type EcommerceOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig

/**
 * Returns the override of the ecommerce plugin's `products` collection, which
 * holds only prices, the variants join and a flat stock count; every field a
 * customer sees is this plugin's. The flat `inventory` is removed; with the
 * location plugin, stock is counted per location instead, on a product
 * without variants (the ecommerce plugin's own condition for that field).
 * Every product has a weight, which prices its shipping, and carries a
 * `meta` group where the app runs the SEO plugin.
 */
export const productsOverride =
  ({
    places,
    seo,
    slugMap: slugs,
    weightUnit,
  }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    // Stated, not inherited: a collection says whether it keeps versions.
    // The value is the ecommerce plugin's own, so the schema does not change.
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
      { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'title' },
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
      ...addWholePriceValidation(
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
        ...(places ? [setStockFromStored] : []),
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
