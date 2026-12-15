import type {
  ExportBeforeHook,
  ImportBeforeHook,
  ImportExportPluginConfig,
} from '@payloadcms/plugin-import-export/types'
import type {
  Access,
  CollectionConfig,
  CollectionSlug,
  PayloadRequest,
} from 'payload'

import { getMinorUnits } from '@pravahaone/payload-payment/lib'

import { formatOrderNumber, getTotal } from './lib/orders'
import { getOrderCurrency, getStoreOptions, type StoreAccess } from './options'
import {
  CATEGORIES_SLUG,
  ORDERS_SLUG,
  PRODUCT_COLLECTIONS_SLUG,
  PRODUCTS_SLUG,
  VARIANT_OPTIONS_SLUG,
  VARIANT_TYPES_SLUG,
  VARIANTS_SLUG,
} from './slugs'

type Collections = ImportExportPluginConfig['collections']

/**
 * A relationship a spreadsheet may fill by a code a person reads, and the
 * fields of the target that code is matched on.
 */
type ByCode = { field: string; keys: readonly string[]; to: CollectionSlug }

/**
 * Turns the codes in a batch's relationship columns into ids: a value that
 * is the id of a document of the target is kept, so a file exported and
 * imported again keeps its links; any other text is matched on the
 * target's `keys`, one at a time in their order. A value that names nothing
 * is kept as it is, and refused by the relationship's own check, with its
 * reason in the import's summary. The job runs with no person on its
 * request, so the code is looked up with `overrideAccess`; the document is
 * written as the person who imports it.
 */
const resolveCodes =
  (relations: readonly ByCode[]): ImportBeforeHook =>
  async ({ data, req }) => {
    const found = new Map<string, number | string | undefined>()
    const lookUp = async (relation: ByCode, code: string) => {
      // A code that is no id of the target's kind fails the read: not an id.
      const byId = await req.payload
        .findByID({
          collection: relation.to,
          depth: 0,
          disableErrors: true,
          id: code,
          overrideAccess: true,
          req,
          select: {},
        })
        .catch(() => null)
      if (byId) return byId.id
      for (const name of relation.keys) {
        const doc = await req.payload.findOne({
          collection: relation.to,
          depth: 0,
          overrideAccess: true,
          req,
          select: {},
          where: { [name]: { equals: code } },
        })
        if (doc) return doc.id
      }
      return undefined
    }
    const getIdByCode = async (relation: ByCode, value: unknown) => {
      if (typeof value !== 'string' && typeof value !== 'number') return value
      const code = String(value).trim()
      if (!code) return value
      const key = `${relation.to}:${code}`
      if (!found.has(key)) found.set(key, await lookUp(relation, code))
      return found.get(key) ?? value
    }
    return Promise.all(
      data.map(async (row) => {
        const resolved: Record<string, unknown> = { ...row }
        for (const relation of relations) {
          const value = resolved[relation.field]
          if (value === undefined || value === null) continue
          resolved[relation.field] = Array.isArray(value)
            ? await Promise.all(
                value.map((each) => getIdByCode(relation, each)),
              )
            : await getIdByCode(relation, value)
        }
        return resolved as typeof row
      }),
    )
  }

/**
 * An import runs in the request that uploads its file: a job would fetch
 * the file back through the files' access with nobody signed in, which a
 * private bucket refuses.
 */
const inRequest = { disableJobsQueue: true } as const

const byCode = (...relations: ByCode[]) => ({
  ...inRequest,
  hooks: { before: resolveCodes(relations) },
})

/** An order as the books read it. */
type BookedOrder = {
  amount?: null | number
  createdAt?: string
  currency?: null | string
  fulfillment?: null | { status?: null | string }
  fulfillmentMethod?: null | string
  id: number | string
  lines?: null | {
    discounts?: null | { amount?: null | number }[]
    shipping?: null | { amount?: null | number }
    subtotal?: null | number
    tax?: null | {
      amount?: null | number
      included?: boolean | null
      rate?: null | number
    }
    total?: null | number
  }
  payment?: null | {
    method?: null | string
    refundedAmount?: null | number
    status?: null | string
  }
  status?: null | string
}

/**
 * Shapes every CSV export of the orders as a spreadsheet for the books: one
 * row per order, with its date, its number and where it stands, and each
 * amount in the currency's main unit, the discounts added up. The admin
 * panel fills the columns from the list's, so the orders are read again by
 * id, for the fields the books need; they were read under the exporter's
 * access already. A JSON file is Payload's own documents.
 */
const formatOrdersExport: ExportBeforeHook = async ({
  data,
  format,
  originalData,
  req,
}) => {
  if (format !== 'csv') return data
  const ids = (originalData as { id: number | string }[]).map(({ id }) => id)
  if (ids.length === 0) return data
  const { docs } = await req.payload.find({
    collection: ORDERS_SLUG,
    depth: 0,
    limit: ids.length,
    overrideAccess: true,
    pagination: false,
    req,
    select: {
      amount: true,
      createdAt: true,
      currency: true,
      fulfillmentMethod: true,
      lines: true,
      payment: { method: true, refundedAmount: true, status: true },
      status: true,
    },
    where: { id: { in: ids } },
  })
  const byId = new Map(
    (docs as unknown as BookedOrder[]).map((order) => [
      String(order.id),
      order,
    ]),
  )
  return ids.flatMap((id) => {
    const order = byId.get(String(id))
    if (!order) return []
    const currency = getOrderCurrency(order, req.payload)
    const units = getMinorUnits(currency)
    const amount = (value: null | number | undefined) =>
      ((value ?? 0) / units).toFixed(Math.round(Math.log10(units)))
    const lines = order.lines ?? {}
    return [
      {
        date: order.createdAt ?? '',
        orderNumber: formatOrderNumber(order.id),
        status: order.status ?? '',
        paymentStatus: order.payment?.status ?? '',
        paymentMethod: order.payment?.method ?? '',
        fulfillment: order.fulfillmentMethod ?? '',
        currency,
        subtotal: amount(lines.subtotal),
        discounts: amount(
          (lines.discounts ?? []).reduce(
            (sum, discount) => sum + (discount.amount ?? 0),
            0,
          ),
        ),
        taxRate: lines.tax?.rate ?? '',
        tax: amount(lines.tax?.amount),
        // Inside the total already where the prices include it.
        taxIncluded: lines.tax?.included ? 'yes' : 'no',
        shipping: amount(lines.shipping?.amount),
        total: amount(getTotal(order)),
        refunded: amount(order.payment?.refundedAmount),
      },
    ]
  })
}

/**
 * The store's collections in Payload's import-export plugin. Products,
 * variants, categories, product collections and variant types and options
 * are exported and imported; an import may name a product by its `sku` or
 * slug, a category or product collection by its slug, and a variant type by
 * its name, where Payload's own columns take an id. Orders are exported
 * only, shaped for the books.
 */
const STORE_IMPORT_EXPORT: Collections = [
  {
    slug: PRODUCTS_SLUG,
    import: byCode(
      { field: 'categories', keys: ['slug'], to: CATEGORIES_SLUG },
      { field: 'collections', keys: ['slug'], to: PRODUCT_COLLECTIONS_SLUG },
    ),
  },
  {
    slug: VARIANTS_SLUG,
    import: byCode({
      field: 'product',
      keys: ['sku', 'slug'],
      to: PRODUCTS_SLUG,
    }),
  },
  {
    slug: CATEGORIES_SLUG,
    import: byCode({ field: 'parent', keys: ['slug'], to: CATEGORIES_SLUG }),
  },
  { slug: PRODUCT_COLLECTIONS_SLUG, import: inRequest },
  { slug: VARIANT_TYPES_SLUG, import: inRequest },
  {
    slug: VARIANT_OPTIONS_SLUG,
    import: byCode({
      field: 'variantType',
      keys: ['name'],
      to: VARIANT_TYPES_SLUG,
    }),
  },
  // Exported for the books; an order is never written from a file.
  {
    slug: ORDERS_SLUG,
    export: { hooks: { before: formatOrdersExport } },
    import: false,
  },
]

/** The permissions that let a person see each collection's files. */
const READERS: Record<string, readonly (keyof StoreAccess)[]> = {
  [CATEGORIES_SLUG]: ['manageProducts', 'manageStoreSettings'],
  [ORDERS_SLUG]: ['manageOrders', 'manageStoreSettings'],
  [PRODUCT_COLLECTIONS_SLUG]: ['manageProducts', 'manageStoreSettings'],
  [PRODUCTS_SLUG]: ['manageProducts', 'manageInventory', 'manageStoreSettings'],
  [VARIANT_OPTIONS_SLUG]: ['manageProducts', 'manageStoreSettings'],
  [VARIANT_TYPES_SLUG]: ['manageProducts', 'manageStoreSettings'],
  [VARIANTS_SLUG]: ['manageProducts', 'manageInventory', 'manageStoreSettings'],
}

/**
 * Returns the collections whose files the request's person may see: those
 * their permissions cover.
 */
const coveredFor = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
): string[] => {
  if (!req.user) return []
  const { access } = getStoreOptions(req.payload)
  return Object.entries(READERS)
    .filter(([, names]) => names.some((name) => access[name]({ req })))
    .map(([slug]) => slug)
}

/**
 * Access to the import and export files: made, read and removed by staff
 * whose permissions cover the collection a file holds, so a merchandiser
 * never opens a file of orders. The documents an import writes follow each
 * collection's own access.
 */
const canAccessImportExportFiles: Access = ({ req }) => {
  const slugs = coveredFor(req)
  return slugs.length > 0 ? { collectionSlug: { in: slugs } } : false
}

const withFilesAccess = ({
  collection,
}: {
  collection: CollectionConfig
}): CollectionConfig => ({
  ...collection,
  access: {
    ...collection.access,
    // Asked with no file, as the panel asks before it offers an import:
    // whether any collection is the person's.
    create: ({ data, req }) => {
      const covered = coveredFor(req)
      const slug = (data as { collectionSlug?: unknown } | undefined)
        ?.collectionSlug
      return slug === undefined
        ? covered.length > 0
        : typeof slug === 'string' && covered.includes(slug)
    },
    delete: canAccessImportExportFiles,
    read: canAccessImportExportFiles,
  },
})

/**
 * Returns the options of Payload's import-export plugin for the store's
 * collections, with `collections` of your own after them. The files of the
 * import and the export are the staff's whose permissions cover the
 * collection a file holds; no permission covers a file of a collection the
 * store does not list. Imports run in the request. Payload's plugin must run
 * after the store, which makes the collections.
 *
 * @example
 * ```ts
 * Object.assign(importExportPlugin(createStoreImportExportOptions()), {
 *   order: 100,
 * })
 * ```
 */
export const createStoreImportExportOptions = ({
  collections = [],
}: { collections?: Collections } = {}): ImportExportPluginConfig => ({
  collections: [...STORE_IMPORT_EXPORT, ...collections],
  overrideExportCollection: withFilesAccess,
  overrideImportCollection: withFilesAccess,
})
