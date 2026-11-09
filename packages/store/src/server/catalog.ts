import type { Payload, TypedLocale, Where } from 'payload'

import {
  buildCategoryTree,
  collectCategoryIds,
  findNodeBySlug,
  type CategoryNode,
} from '../lib/category-tree'
import { defaultLocaleOf } from '../locales'
import { storeOptions } from '../options'
import {
  CATEGORIES_SLUG,
  LOCATIONS_SLUG,
  PRODUCT_COLLECTIONS_SLUG,
  PRODUCTS_SLUG,
} from '../slugs'
import type {
  Category,
  PickupLocation,
  Product,
  ProductCollection,
} from '../types'

/**
 * Returns the catalog readers, bound once to the app's Payload. Every reader
 * runs as a signed-out visitor would (`overrideAccess: false`), so the
 * products collection's own rule, published only, does the filtering.
 */
export const storeServer = (getPayload: () => Promise<Payload>) => {
  const localeArgs = (payload: Payload, locale: string) => ({
    fallbackLocale: defaultLocaleOf(payload) as TypedLocale,
    locale: locale as TypedLocale,
  })

  /**
   * One published product by slug, with its relations two hops deep: the
   * variants join resolves to variant documents in one hop, and each
   * variant's options to option documents in the second, which the
   * picker needs to group options by their type. Depth two also covers
   * the images, categories, collections and bundle items.
   */
  const getProductBySlug = async ({
    locale,
    slug,
  }: {
    locale: string
    slug: string
  }): Promise<Product | null> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: PRODUCTS_SLUG,
      ...localeArgs(payload, locale),
      depth: 2,
      limit: 1,
      overrideAccess: false,
      pagination: false,
      where: { slug: { equals: slug } },
    })
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    return (result.docs[0] as Product | undefined) ?? null
  }

  /**
   * The published products `where` holds, by title, two hundred at most:
   * a facet past that needs pages, not a higher cap.
   */
  const getPublishedProducts = async ({
    locale,
    where,
  }: {
    locale: string
    where?: Where
  }): Promise<Product[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: PRODUCTS_SLUG,
      ...localeArgs(payload, locale),
      limit: 200,
      overrideAccess: false,
      pagination: false,
      sort: 'title',
      ...(where ? { where } : {}),
    })
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result.docs as Product[]
  }

  /** Every product category, flat, `parent` left as an id for the tree built from them. */
  const getProductCategories = async ({
    locale,
  }: {
    locale: string
  }): Promise<Category[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: CATEGORIES_SLUG,
      ...localeArgs(payload, locale),
      depth: 0,
      limit: 200,
      overrideAccess: false,
      pagination: false,
      sort: 'title',
    })
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result.docs as Category[]
  }

  /** Every merchandising group, flat. */
  const getProductCollections = async ({
    locale,
  }: {
    locale: string
  }): Promise<ProductCollection[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: PRODUCT_COLLECTIONS_SLUG,
      ...localeArgs(payload, locale),
      depth: 0,
      limit: 200,
      overrideAccess: false,
      pagination: false,
      sort: 'title',
    })
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result.docs as ProductCollection[]
  }

  /** The active locations an order can be collected at, for the checkout's picker; none in a site without locations. */
  const getPickupLocations = async ({
    locale,
  }: {
    locale: string
  }): Promise<PickupLocation[]> => {
    const payload = await getPayload()
    if (!storeOptions(payload).places) return []
    const result = await payload.find({
      collection: LOCATIONS_SLUG,
      ...localeArgs(payload, locale),
      depth: 0,
      limit: 100,
      overrideAccess: false,
      pagination: false,
      where: { active: { equals: true }, offersPickup: { equals: true } },
    })
    return result.docs.map((location) => ({
      id: String(location.id),
      name: location.name,
    }))
  }

  /**
   * The catalog as the URL's facets choose it: every category and
   * merchandising group, for the sidebar, and the published products in
   * the category `category` names or any beneath it, and in the group
   * `collection` names. A slug that names nothing filters nothing.
   */
  const getCatalog = async ({
    category,
    collection,
    locale,
  }: {
    category?: null | string
    collection?: null | string
    locale: string
  }): Promise<{
    activeCategory: CategoryNode | null
    activeCollection: null | ProductCollection
    categories: Category[]
    collections: ProductCollection[]
    products: Product[]
  }> => {
    const [categories, collections] = await Promise.all([
      getProductCategories({ locale }),
      getProductCollections({ locale }),
    ])
    const activeCategory = category
      ? findNodeBySlug(buildCategoryTree(categories), category)
      : null
    const activeCollection = collection
      ? (collections.find((group) => group.slug === collection) ?? null)
      : null
    const products = await getPublishedProducts({
      locale,
      where: {
        and: [
          ...(activeCategory
            ? [{ categories: { in: collectCategoryIds(activeCategory) } }]
            : []),
          ...(activeCollection
            ? [{ collections: { in: [activeCollection.id] } }]
            : []),
        ],
      },
    })
    return {
      activeCategory,
      activeCollection,
      categories,
      collections,
      products,
    }
  }

  return {
    getCatalog,
    getPickupLocations,
    getProductBySlug,
    getProductCategories,
    getProductCollections,
    getPublishedProducts,
  }
}
