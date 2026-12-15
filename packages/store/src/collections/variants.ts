import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  PayloadRequest,
  TypeWithID,
} from 'payload'
import { extractID, fieldAffectsData } from 'payload/shared'

import {
  revalidateEveryLocale,
  hasSideEffectsDisabled,
} from '@pravahaone/shared/payload'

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
import { getStoreOptions, type ResolvedStoreOptions } from '../options'
import { PRODUCTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import { buildProductPagePath, type EcommerceOverride } from './products'

type Variant = TypeWithID & {
  _status?: null | string
  product?: null | number | string | TypeWithID
}

const shown = (variant: null | undefined | Variant): variant is Variant =>
  Boolean(variant) &&
  (variant?._status === undefined || variant._status === 'published')

/**
 * Revalidates, in every language, the page of each product whose variant is
 * or was published, since a product's page shows its variants' prices. The
 * product's slug is read with `overrideAccess`, for this alone; nothing runs
 * under `context.disableSideEffects` or `context.disableRevalidate`.
 */
const purgeProducts = async (
  req: PayloadRequest,
  variants: (null | undefined | Variant)[],
): Promise<void> => {
  const { revalidate } = getStoreOptions(req.payload)
  if (hasSideEffectsDisabled(req.context, 'disableRevalidate') || !revalidate)
    return
  const ids = [
    ...new Set(
      variants
        .filter(shown)
        .flatMap(({ product }) => (product ? [extractID(product)] : [])),
    ),
  ]
  if (ids.length === 0) return
  const { docs } = await req.payload.find({
    collection: PRODUCTS_SLUG,
    depth: 0,
    limit: ids.length,
    overrideAccess: true,
    pagination: false,
    req,
    select: { slug: true },
    where: { id: { in: ids } },
  })
  for (const { slug } of docs as { slug?: null | string }[])
    if (slug) revalidateEveryLocale(revalidate, req, buildProductPagePath(slug))
}

const revalidateProductsAfterChange: CollectionAfterChangeHook<
  Variant
> = async ({ doc, previousDoc, req }) => {
  await purgeProducts(req, [doc, previousDoc?.id ? previousDoc : undefined])
  return doc
}

const revalidateProductsAfterDelete: CollectionAfterDeleteHook<
  Variant
> = async ({ doc, req }) => {
  await purgeProducts(req, [doc])
  return doc
}

/**
 * Returns the override of the ecommerce plugin's `variants` collection. A
 * variant keeps the ecommerce plugin's admin-only title, its product, options
 * and prices, and gains what a customer sees of it: a description and images
 * of its own that win over the product's when present, identifiers and a scan
 * code, a weight of its own when it differs from the product's, and, with the
 * location plugin, its own stock per location in place of the flat count. A
 * change to it revalidates its product's page.
 */
export const variantsOverride =
  ({
    places,
    slugMap: slugs,
    weightUnit,
  }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    // Stated, not inherited: a collection says whether it keeps versions.
    // The value is the ecommerce plugin's own, so the schema does not change.
    versions: { drafts: { autosave: true } },
    fields: [
      ...addWholePriceValidation(
        defaultCollection.fields.filter(
          (field) => !(fieldAffectsData(field) && field.name === 'inventory'),
        ),
      ),
      skuField(),
      compareAtPriceField(),
      {
        name: 'description',
        type: 'textarea',
        localized: true,
        admin: {
          description: tr('store:variants.detailDescription'),
        },
      },
      productImagesField(slugs.media),
      productIdentifiersField(),
      ...scanCodeFields(),
      weightField({ overrides: true, unit: weightUnit }),
      ...(places ? [trackStockField(), inventoryByLocationField()] : []),
    ],
    hooks: {
      ...defaultCollection.hooks,
      beforeChange: [
        ...(defaultCollection.hooks?.beforeChange ?? []),
        ...(places ? [setStockFromStored] : []),
      ],
      afterChange: [
        ...(defaultCollection.hooks?.afterChange ?? []),
        revalidateProductsAfterChange,
      ],
      afterDelete: [
        ...(defaultCollection.hooks?.afterDelete ?? []),
        revalidateProductsAfterDelete,
      ],
    },
  })

/**
 * Turns versions off on the `variantTypes` collection: a variant type
 * ("Size") is not editorial content.
 */
export const variantTypesOverride: EcommerceOverride = ({
  defaultCollection,
}) => ({
  ...defaultCollection,
  versions: false,
})

/**
 * Turns versions off on the `variantOptions` collection: a variant option
 * ("Large") is not editorial content.
 */
export const variantOptionsOverride: EcommerceOverride = ({
  defaultCollection,
}) => ({
  ...defaultCollection,
  versions: false,
})
