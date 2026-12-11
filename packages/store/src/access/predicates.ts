import type {
  Access,
  AccessResult,
  CollectionBeforeChangeHook,
  Field,
  FieldAccess,
  PayloadRequest,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { idOf } from '@pravahaone/shared'
import { publishedWhere } from '@pravahaone/shared/payload'

import { storeOptions, type StoreAccess } from '../options'
import type { Product } from '../types'

export { isCustomerFieldLevel } from './is-customer'

/** What a check needs of a request: whose it is, and the config whose permission answers. */
type Req = Pick<PayloadRequest, 'payload' | 'user'>

/** The name of one of the plugin's permissions. */
type PermissionName = keyof StoreAccess

/**
 * Whether the site answers yes for the request's person to any of the
 * permissions, read from the request's own config. A permission answers at once:
 * a promise or a `Where` would read as yes, so either is refused.
 */
const hasAnyPermission = (
  req: Req,
  ...permissions: PermissionName[]
): boolean => {
  const { access } = storeOptions(req.payload)
  return permissions.some((name) => {
    const answer: unknown = access[name]({ req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `store: the permission \`${name}\` answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  })
}

const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

const canFieldLevel =
  (...permissions: PermissionName[]): FieldAccess =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Anyone, signed in or not. */
export const anyone: Access = () => true

/**
 * Who reaches the store's records. Four acts, none tied to a
 * location: keeping what is sold, keeping the counts, working the orders,
 * and keeping the store's rules. A customer reads their own orders, carts
 * and addresses by the owner rule, with none of them.
 */
export const canCatalog = can('manageProducts')
const canManageOrders = can('manageOrders')
export const canManage = can('manageStoreSettings')
/** A product is changed by whoever manages products or the stock counts; the fields say which. */
const canChangeProducts = can('manageProducts', 'manageInventory')

const catalogFieldLevel = canFieldLevel('manageProducts')
const stockFieldLevel = canFieldLevel('manageInventory')
export const ordersFieldLevel = canFieldLevel('manageOrders')

/** Whether the request's person manages orders: the payments inbox's allocation target asks it. */
export const manageOrders = (req: Req): boolean =>
  hasAnyPermission(req, 'manageOrders')

/**
 * A product or a variant not yet published is read by whoever manages
 * products or the stock counts; everyone else, the published ones.
 */
export const draftsOrPublished: Access = ({ req, slug }) =>
  hasAnyPermission(req, 'manageProducts', 'manageInventory')
    ? true
    : publishedWhere(req.payload, slug, req.locale)

/** Rows whose `customer` is the request's user, or everything for whoever the site says for one of the permissions. */
const ownerOr =
  (...permissions: PermissionName[]): Access =>
  ({ req }) => {
    if (!req.user) return false
    if (hasAnyPermission(req, ...permissions)) return true
    return { customer: { equals: req.user.id } }
  }

/** An order is read by its customer and by whoever manages orders. */
const ordersOrOwn: Access = ownerOr('manageOrders', 'manageStoreSettings')

/** A cart or a saved address is its customer's, and whoever manages the store's settings reads and corrects them all. */
const customersOwn: Access = ownerOr('manageStoreSettings')

/**
 * A cart is its customer's, a guest's by the secret the ecommerce plugin
 * handed them when they opened it (`?secret=`, or the request's context as
 * the plugin's item routes set it), and whoever manages the store's settings
 * reaches them all. An account that signs in holding a guest cart's secret
 * reaches that cart too, so the plugin's `onLogin` can move it to them.
 */
const cartHolders: Access = ({ req }): AccessResult => {
  if (req.user && hasAnyPermission(req, 'manageStoreSettings')) return true
  const secret = req.context?.cartSecret ?? req.query?.secret
  const held =
    typeof secret === 'string' && secret ? { secret: { equals: secret } } : null
  if (!req.user) return held ?? false
  const own = { customer: { equals: req.user.id } }
  return held ? { or: [own, held] } : own
}

/**
 * Who a cart is for, as a request may write it: a visitor's has none, so
 * the plugin gives it a secret; a member names themselves, as the plugin's
 * client does on opening one and on moving a guest's cart to the account
 * that signs in. Another account is named by whoever manages the store's
 * settings alone, and a value nobody may write is left as it was. Code that
 * overrides access writes what it likes.
 */
const cartCustomerFieldLevel: FieldAccess = ({ data, doc, req }) => {
  if (hasAnyPermission(req, 'manageStoreSettings')) return true
  const asked = (data as null | { customer?: unknown })?.customer
  const id = asked ? String(idOf(asked as string)) : null
  const had = (doc as null | { customer?: unknown })?.customer
  return (
    id === (req.user ? String(req.user.id) : null) ||
    (had !== undefined && id === (had ? String(idOf(had as string)) : null))
  )
}

/** Any signed-in account may open a cart or save an address; the row is theirs from then on. */
const signedIn: Access = ({ req }) => Boolean(req.user)

/** The fields whoever manages the inventory may change on a product or a variant. */
const STOCK_FIELDS: readonly string[] = ['inventoryByLocation']

const both =
  (own: FieldAccess, also: FieldAccess): FieldAccess =>
  async (args) =>
    Boolean(await own(args)) && Boolean(await also(args))

/**
 * A product's fields, by who may change them: the stock counts
 * are `manageInventory`'s, every other field `manageProducts`'s, a field
 * added later included, so `manageInventory`'s reach stays a list. A rule a field
 * already had stays and only narrows. Walks rows, collapsibles, unnamed
 * groups (the plugin's prices) and tabs, as core's guard on `users` does.
 */
const guardProductFields = (fields: Field[]): Field[] =>
  fields.map((field) => {
    if (
      field.type === 'row' ||
      field.type === 'collapsible' ||
      (field.type === 'group' && !fieldAffectsData(field))
    ) {
      return { ...field, fields: guardProductFields(field.fields) }
    }
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: guardProductFields(tab.fields),
        })),
      }
    }
    if (!fieldAffectsData(field)) return field
    // A join holds nothing of its own to write.
    if (field.type === 'join') return field
    const rule = STOCK_FIELDS.includes(field.name)
      ? stockFieldLevel
      : catalogFieldLevel
    const own = field.access?.update
    return {
      ...field,
      access: { ...field.access, update: own ? both(own, rule) : rule },
    }
  })

/**
 * Publishing is the catalog's. `_status` is Payload's, not a field a rule
 * can sit on, so a save by someone who manages only the inventory keeps the
 * status the product had.
 */
const keepStatusForStockOnly: CollectionBeforeChangeHook<Product> = ({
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
 * A product's or a variant's access, put on after the module's own override
 * has added its fields, so the guard sees every one of them.
 */
export const asProduct =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: canCatalog,
        delete: canCatalog,
        read: draftsOrPublished,
        // Old published versions keep prices and text since changed.
        readVersions: canChangeProducts,
        update: canChangeProducts,
      },
      fields: guardProductFields(collection.fields),
      hooks: {
        ...collection.hooks,
        beforeChange: [
          ...(collection.hooks?.beforeChange ?? []),
          keepStatusForStockOnly,
        ],
      },
    }
  }

/** What names a variant ("Size", "Large"): the catalog's to write, anyone's to read. */
export const asCatalogList =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: canCatalog,
        delete: canCatalog,
        read: anyone,
        update: canCatalog,
      },
    }
  }

/**
 * A cart or a saved address: opened by any signed-in account, then its
 * customer's alone, with whoever manages the store's settings reaching them all.
 * The same rule the ecommerce plugin composes from its `access` hooks,
 * written here so it is declared for what it is.
 */
export const asCustomersOwn =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: signedIn,
        delete: customersOwn,
        read: customersOwn,
        update: customersOwn,
      },
    }
  }

/**
 * Wraps the carts override with access: anyone, a guest included, opens a
 * cart, and then only its holder reaches it.
 */
export const asCart =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        create: anyone,
        delete: cartHolders,
        read: cartHolders,
        update: cartHolders,
      },
      fields: collection.fields.map((field) =>
        field.type === 'relationship' && field.name === 'customer'
          ? {
              ...field,
              access: {
                ...field.access,
                create: cartCustomerFieldLevel,
                update: cartCustomerFieldLevel,
              },
            }
          : field,
      ),
    }
  }

/** An order: handled by whoever manages orders, read by its customer too, removed by whoever manages the store's settings. */
export const asOrders =
  (override: Override): Override =>
  (args) => {
    const collection = override(args)
    return {
      ...collection,
      access: {
        ...collection.access,
        read: ordersOrOwn,
        update: canManageOrders,
      },
    }
  }

/** What was paid: read by whoever manages orders; written by the store's own code and whoever manages the store's settings. */
export const asTransactions =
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
