import type {
  Access,
  AccessResult,
  CollectionBeforeChangeHook,
  Field,
  FieldAccess,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { getId } from '@pravahaone/shared'
import {
  createPermissionChecks,
  buildPublishedWhere,
} from '@pravahaone/shared/payload'

import { getStoreOptions, type Permission, type StoreAccess } from '../options'
import type { Product } from '../types'

/** The name of one of the plugin's permissions. */
type PermissionName = keyof StoreAccess

const checks = createPermissionChecks<PermissionName>(
  'store',
  (payload) => getStoreOptions(payload).access,
)

/**
 * The plugin's permission checks: `can` and `canFieldLevel` build access
 * functions, and `hasAnyPermission` answers whether the request's person
 * holds any of the named permissions.
 */
const { can, canFieldLevel, hasAnyPermission } = checks

/** Anyone, signed in or not. */
export const anyone: Access = () => true

/**
 * Returns whether the request's person may manage products. None of the
 * plugin's permissions is tied to a location, and a customer reads their own
 * orders and carts without any of them.
 */
export const canManageProducts = can('manageProducts')
/**
 * Returns whether the request's person may manage orders; the payments inbox
 * target asks it.
 */
export const canManageOrders: Permission = ({ req }) =>
  hasAnyPermission(req, 'manageOrders')
export const canManageStoreSettings = can('manageStoreSettings')
/**
 * Returns whether the request's person may manage products or the stock
 * counts; the field rules decide which fields each may change.
 */
const canChangeProducts = can('manageProducts', 'manageInventory')

const canManageProductsField = canFieldLevel('manageProducts')
const canManageStoreSettingsField = canFieldLevel('manageStoreSettings')
const canManageInventoryField = canFieldLevel('manageInventory')
export const canManageOrdersField = canFieldLevel('manageOrders')

/**
 * Lets whoever manages products or the stock counts read every product and
 * variant, and everyone else only the published ones.
 */
export const canReadProducts: Access = ({ req, slug }) =>
  hasAnyPermission(req, 'manageProducts', 'manageInventory')
    ? true
    : buildPublishedWhere(req.payload, slug, req.locale)

/**
 * Returns access to the documents whose `customer` is the request's user, or
 * to all of them for whoever holds one of `permissions`.
 */
const createOwnerAccess =
  (...permissions: PermissionName[]): Access =>
  ({ req }) => {
    if (!req.user) return false
    if (hasAnyPermission(req, ...permissions)) return true
    return { customer: { equals: req.user.id } }
  }

/**
 * Read access to orders: an order's customer, and whoever manages orders or
 * store settings.
 */
const canReadOrders: Access = createOwnerAccess(
  'manageOrders',
  'manageStoreSettings',
)

/**
 * Access to carts: a customer reaches their own, a guest theirs by the secret
 * the ecommerce plugin gave them when they opened it (`?secret=`, or the
 * request's context as the ecommerce plugin's item routes set it), and
 * whoever holds `manageStoreSettings` reaches all. An account that signs in
 * holding a guest cart's secret reaches that cart too, so the ecommerce
 * plugin's `onLogin` can move it to them.
 */
const canAccessCarts: Access = ({ req }): AccessResult => {
  if (req.user && hasAnyPermission(req, 'manageStoreSettings')) return true
  const secret = req.context?.cartSecret ?? req.query?.secret
  const held =
    typeof secret === 'string' && secret ? { secret: { equals: secret } } : null
  if (!req.user) return held ?? false
  const own = { customer: { equals: req.user.id } }
  return held ? { or: [own, held] } : own
}

/**
 * Field access to a cart's `customer`. A visitor's cart names nobody, so the
 * ecommerce plugin gives it a secret; a member names themselves, as the
 * ecommerce plugin's client does when it opens a cart and when it moves a
 * guest's cart to the account that signs in. Only whoever holds
 * `manageStoreSettings` names another account, and a value left as it was
 * is allowed. Code that overrides access writes what it likes.
 */
const canWriteCartCustomer: FieldAccess = ({ data, doc, req }) => {
  if (hasAnyPermission(req, 'manageStoreSettings')) return true
  const asked = (data as null | { customer?: unknown })?.customer
  const id = asked ? String(getId(asked as string)) : null
  const had = (doc as null | { customer?: unknown })?.customer
  return (
    id === (req.user ? String(req.user.id) : null) ||
    (had !== undefined && id === (had ? String(getId(had as string)) : null))
  )
}

/** The fields of a product or variant that whoever manages stock may change. */
const STOCK_FIELDS: readonly string[] = ['inventoryByLocation', 'trackStock']

const combineFieldAccess =
  (own: FieldAccess, also: FieldAccess): FieldAccess =>
  async (args) =>
    Boolean(await own(args)) && Boolean(await also(args))

/**
 * Returns a product's fields, each with the permission that may change it:
 * the stock fields need `manageInventory`, and every other field, one added
 * later included, needs `manageProducts`, so `manageInventory` reaches only
 * the listed fields. A rule a field already had stays and only narrows. Walks
 * rows, collapsibles, unnamed groups (the ecommerce plugin's prices) and tabs.
 */
const applyProductFieldAccess = (fields: Field[]): Field[] =>
  fields.map((field) => {
    if (
      field.type === 'row' ||
      field.type === 'collapsible' ||
      (field.type === 'group' && !fieldAffectsData(field))
    ) {
      return { ...field, fields: applyProductFieldAccess(field.fields) }
    }
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: applyProductFieldAccess(tab.fields),
        })),
      }
    }
    if (!fieldAffectsData(field)) return field
    // A join holds nothing of its own to write.
    if (field.type === 'join') return field
    const rule = STOCK_FIELDS.includes(field.name)
      ? canManageInventoryField
      : canManageProductsField
    const own = field.access?.update
    return {
      ...field,
      access: {
        ...field.access,
        update: own ? combineFieldAccess(own, rule) : rule,
      },
    }
  })

/**
 * Keeps a product's publish status on a save by someone who manages only the
 * stock: publishing needs `manageProducts`, and `_status` is Payload's, so no
 * field rule can guard it.
 */
const setStatusForInventoryEdits: CollectionBeforeChangeHook<Product> = ({
  data,
  originalDoc,
  req,
}) => {
  if (!req.user || hasAnyPermission(req, 'manageProducts')) return data
  if (!originalDoc || data._status === undefined) return data
  return { ...data, _status: originalDoc._status }
}

type Override = (args: {
  defaultCollection: import('payload').CollectionConfig
}) => import('payload').CollectionConfig

/**
 * Wraps a product or variant collection override with the plugin's access,
 * applied after the override has added its fields so the field rules reach
 * every one of them.
 */
export const applyProductAccess =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: canManageProducts,
        delete: canManageProducts,
        read: canReadProducts,
        // Old published versions keep prices and text since changed.
        readVersions: canChangeProducts,
        update: canChangeProducts,
      },
      fields: applyProductFieldAccess(collection.fields),
      hooks: {
        ...collection.hooks,
        beforeChange: [
          ...(collection.hooks?.beforeChange ?? []),
          setStatusForInventoryEdits,
        ],
      },
    }
  }

/**
 * Wraps a variant type or option override ("Size", "Large") with access:
 * anyone reads, and whoever manages products writes.
 */
export const applyCatalogListAccess =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: canManageProducts,
        delete: canManageProducts,
        read: anyone,
        update: canManageProducts,
      },
    }
  }

/**
 * Wraps the carts override with access: anyone, a guest included, opens a
 * cart, and then only its holder reaches it.
 */
export const applyCartAccess =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: anyone,
        delete: canAccessCarts,
        read: canAccessCarts,
        update: canAccessCarts,
      },
      fields: collection.fields.map((field) =>
        field.type === 'relationship' && field.name === 'customer'
          ? {
              ...field,
              access: {
                ...field.access,
                create: canWriteCartCustomer,
                update: canWriteCartCustomer,
              },
            }
          : field,
      ),
    }
  }

/**
 * What an order costs and whose it is: a clerk could otherwise hand it over
 * as paid for a token entry, or give it and its address to someone else.
 */
const ORDER_TERMS_FIELDS: readonly string[] = [
  'amount',
  'currency',
  'customer',
  'customerEmail',
]

/**
 * Returns an order's fields with `ORDER_TERMS_FIELDS` changed only by
 * whoever holds `manageStoreSettings`; a save by anyone else keeps them as
 * they were. A rule a field already had stays and only narrows. Walks rows,
 * collapsibles and unnamed groups, where the ecommerce plugin puts the
 * amount and currency.
 */
const applyOrderFieldAccess = (fields: Field[]): Field[] =>
  fields.map((field) => {
    if (
      field.type === 'row' ||
      field.type === 'collapsible' ||
      (field.type === 'group' && !fieldAffectsData(field))
    ) {
      return { ...field, fields: applyOrderFieldAccess(field.fields) }
    }
    // A join holds nothing of its own to write.
    if (!fieldAffectsData(field) || field.type === 'join') return field
    if (!ORDER_TERMS_FIELDS.includes(field.name)) return field
    const own = field.access?.update
    return {
      ...field,
      access: {
        ...field.access,
        update: own
          ? combineFieldAccess(own, canManageStoreSettingsField)
          : canManageStoreSettingsField,
      },
    }
  })

/**
 * Wraps the orders override with access: whoever manages orders updates an
 * order, but not what it costs or whose it is, and its customer reads it; the ecommerce
 * plugin's own rule leaves creating and deleting one to whoever holds
 * `manageStoreSettings`.
 */
export const applyOrderAccess =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        read: canReadOrders,
        update: canManageOrders,
      },
      fields: applyOrderFieldAccess(collection.fields),
    }
  }

/**
 * Wraps the transactions override with access: whoever manages orders reads
 * a transaction; the plugin's code and whoever holds `manageStoreSettings`
 * write one.
 */
export const applyTransactionAccess =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        read: can('manageOrders', 'manageStoreSettings'),
      },
    }
  }
