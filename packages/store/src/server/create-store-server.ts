import type { Payload, TypedLocale, Where } from 'payload'

import {
  buildCategoryTree,
  collectCategoryIds,
  findNodeBySlug,
  type CategoryNode,
} from '../lib/category-tree'
import { getStoreOptions } from '../options'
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

/** How many products a page of the catalog shows. */
export const CATALOG_PAGE_SIZE = 24

/**
 * Returns the words a visitor searched the catalog for, as `like` takes
 * them, or null.
 */
const normalizeSearch = (query: null | string | undefined): null | string => {
  // A control character, such as NUL, which Postgres refuses, is a space.
  const words = query
    ?.replace(/\p{Cc}/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 100)
  return words || null
}

/**
 * Returns the catalog readers, bound once to the app's Payload. Every reader
 * runs as a signed-out visitor would (`overrideAccess: false`), so the
 * products collection's own rule, published only, does the filtering.
 */
export const createStoreServer = (getPayload: () => Promise<Payload>) => {
  /**
   * Returns one published product by slug, with its relations two levels
   * deep: the variants join resolves to variant documents in one level, and
   * each variant's options to option documents in the second, which the
   * picker needs to group options by their type. Depth two also covers the
   * images, categories, collections and bundle items. Every variant is read,
   * past the join's default of ten.
   */
  const getProductBySlug = async ({
    locale,
    slug,
  }: {
    locale: string
    slug: string
  }): Promise<Product | null> => {
    const payload = await getPayload()
    const result = await payload.findOne({
      collection: PRODUCTS_SLUG,
      locale: locale as TypedLocale,
      depth: 2,
      joins: { variants: { limit: 0 } },
      overrideAccess: false,
      where: { slug: { equals: slug } },
    })
    // Read as the plugin's type: an app with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result as Product | null
  }

  /**
   * Returns every published product `where` matches, by title. A page of
   * them is `getCatalog`'s.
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
      locale: locale as TypedLocale,
      overrideAccess: false,
      pagination: false,
      sort: 'title',
      ...(where ? { where } : {}),
    })
    // Read as the plugin's type: an app with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result.docs as Product[]
  }

  /** Returns every product category, flat, with `parent` as an id. */
  const getProductCategories = async ({
    locale,
  }: {
    locale: string
  }): Promise<Category[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: CATEGORIES_SLUG,
      locale: locale as TypedLocale,
      depth: 0,
      overrideAccess: false,
      pagination: false,
      sort: 'title',
    })
    // Read as the plugin's type: an app with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result.docs as Category[]
  }

  /** Returns every product collection, flat. */
  const getProductCollections = async ({
    locale,
  }: {
    locale: string
  }): Promise<ProductCollection[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: PRODUCT_COLLECTIONS_SLUG,
      locale: locale as TypedLocale,
      depth: 0,
      overrideAccess: false,
      pagination: false,
      sort: 'title',
    })
    // Read as the plugin's type: an app with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result.docs as ProductCollection[]
  }

  /**
   * Returns the active locations an order can be collected at, for the
   * checkout's picker; none in an app without locations.
   */
  const getPickupLocations = async ({
    locale,
  }: {
    locale: string
  }): Promise<PickupLocation[]> => {
    const payload = await getPayload()
    if (!getStoreOptions(payload).places) return []
    const result = await payload.find({
      collection: LOCATIONS_SLUG,
      locale: locale as TypedLocale,
      depth: 0,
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
   * Returns the catalog as the URL chooses it: every category and product
   * collection, for the sidebar, and one page of the published products in
   * the category `category` names or any beneath it, in the product
   * collection `collection` names, and with every word of `search` in the
   * title. A slug that names
   * nothing filters nothing; a page past the last is the last.
   */
  const getCatalog = async ({
    category,
    collection,
    locale,
    page,
    search,
  }: {
    category?: null | string
    collection?: null | string
    locale: string
    /** From 1; anything else is the first. */
    page?: null | number | string
    search?: null | string
  }): Promise<{
    activeCategory: CategoryNode | null
    activeCollection: null | ProductCollection
    categories: Category[]
    collections: ProductCollection[]
    page: number
    products: Product[]
    search: null | string
    totalPages: number
    totalProducts: number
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
    const words = normalizeSearch(search)
    const where: Where = {
      and: [
        ...(activeCategory
          ? [{ categories: { in: collectCategoryIds(activeCategory) } }]
          : []),
        ...(activeCollection
          ? [{ collections: { in: [activeCollection.id] } }]
          : []),
        ...(words ? [{ title: { like: words } }] : []),
      ],
    }
    const payload = await getPayload()
    const asked = Number(page)
    const getProductPage = (pageNumber: number) =>
      payload.find({
        collection: PRODUCTS_SLUG,
        locale: locale as TypedLocale,
        // A card shows its pictures and its variants' prices: one level,
        // and every variant, so the from-price sees the cheapest.
        depth: 1,
        joins: { variants: { limit: 0 } },
        limit: CATALOG_PAGE_SIZE,
        overrideAccess: false,
        page: pageNumber,
        sort: 'title',
        where,
      })
    // A safe integer only: 1e20 is an integer, but no offset the database
    // reads.
    const first = Number.isSafeInteger(asked) && asked > 0 ? asked : 1
    let result = await getProductPage(first)
    // Past the last page the adapter counts nothing, so the count is asked.
    if (result.docs.length === 0 && first > 1) {
      const { totalDocs } = await payload.count({
        collection: PRODUCTS_SLUG,
        locale: locale as TypedLocale,
        overrideAccess: false,
        where,
      })
      const last = Math.ceil(totalDocs / CATALOG_PAGE_SIZE)
      if (last > 0) result = await getProductPage(last)
    }
    return {
      activeCategory,
      activeCollection,
      categories,
      collections,
      page: result.page ?? 1,
      // Read as the plugin's type: an app with no generated types gets the
      // fallback rather than Payload's untyped document.
      products: result.docs as Product[],
      search: words,
      totalPages: Math.max(result.totalPages, 1),
      totalProducts: result.totalDocs,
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
