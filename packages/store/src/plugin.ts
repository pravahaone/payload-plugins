import { ecommercePlugin } from '@payloadcms/plugin-ecommerce'
import {
  definePlugin,
  type CollectionConfig,
  type Config,
  type Field,
} from 'payload'
import { fieldHasSubFields } from 'payload/shared'

import {
  PAYMENT_PLUGIN_SLUG,
  registerAllocationTargets,
  registerRefunds,
} from '@pravahaone/payload-payment'
import { registerStripeWebhooks } from '@pravahaone/payload-payment/stripe'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  requireCollections,
  requirePermissions,
  requireRecipients,
  staffOnlyAuthorship,
  warnWithoutTransactions,
  withOverride,
} from '@pravahaone/shared/payload'

import {
  asCart,
  asCatalogList,
  asOrders,
  asProduct,
  asTransactions,
  canManage,
  draftsOrPublished,
  ordersFieldLevel,
} from './access/predicates'
import { categories } from './collections/categories'
import { coupons } from './collections/coupons'
import {
  cartsOverride,
  ordersOverride,
  transactionsOverride,
} from './collections/orders'
import { productCollections } from './collections/product-collections'
import { productsOverride } from './collections/products'
import {
  variantOptionsOverride,
  variantsOverride,
  variantTypesOverride,
} from './collections/variants'
import { storeSettings } from './globals/store-settings'
import { deleteAbandonedCheckoutsTask } from './jobs/abandoned-checkouts'
import { captureHoldTask, lapseOrderTask, remindStaffTask } from './jobs/hold'
import { locationsStore } from './locations/extend'
import {
  resolveStoreOptions,
  storeOptionsStore,
  withGlobalOverride,
  type StoreOptions,
} from './options'
import { guardPaymentEndpoints } from './payments/endpoints'
import { storeOrdersTarget } from './payments/inbox-target'
import { pickupAdapter } from './payments/pickup'
import { storeStripeAdapter } from './payments/stripe'
import { STORE_STRIPE_WEBHOOKS, storeRefunds } from './payments/webhooks'
import { STORE_PERMISSIONS } from './roles'
import {
  CARTS_SLUG,
  LOCATIONS_SLUG,
  ORDERS_SLUG,
  PRODUCTS_SLUG,
  TRANSACTIONS_SLUG,
  VARIANT_OPTIONS_SLUG,
  VARIANT_TYPES_SLUG,
  VARIANTS_SLUG,
} from './slugs'
import { translations } from './translations'
import { usersStore } from './users/extend'

/** The plugin's slug, as `config.plugins` names it and other plugins find it by. */
export const STORE_PLUGIN_SLUG = '@pravahaone/payload-store'

const SEO_PLUGIN_SLUG = '@payloadcms/plugin-seo'

declare module 'payload' {
  interface RegisteredPlugins {
    [STORE_PLUGIN_SLUG]: StoreOptions
  }
}

/**
 * The storefront: the ecommerce plugin wrapped once. A customer
 * is an account where there is one; a guest's cart is held by its secret
 * and their order by the address they give. The
 * merchandising groups, the categories and the coupons are the module's
 * own collections, its rules a global; a product carries plugin-seo's
 * `meta` group where the site runs it. Places are the location plugin's,
 * optional: where the site has them, the plugin's flat stock is replaced
 * by per-location stock, the pickup flag is added to them here, and an
 * order may be collected at one; a site without them ships, and keeps no
 * stock count. The processor, the account's customer, the webhook route
 * and the payments inbox are the payment plugin's
 * (`@pravahaone/payload-payment`), which the plugin requires and says so at
 * boot; payment is the ecommerce plugin's Stripe adapter with the module's
 * own steps on that seam. It runs after the plugins whose collections it
 * extends and points at (the site's accounts and locations), and before
 * the search and translation plugins that read what it registers
 * (`PLUGIN_ORDER.onPlaces`).
 */
export const storePlugin = definePlugin<StoreOptions>({
  slug: STORE_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onPlaces,
  plugin: async ({ config: payloadConfig, options, plugins }) => {
    if (!plugins[PAYMENT_PLUGIN_SLUG]) {
      throw new Error(
        'store: the plugin needs `paymentPlugin` among the plugins, which holds the card processor: its adapter, the account’s customer and the webhook route, and the payments inbox.',
      )
    }
    requirePermissions('store', STORE_PERMISSIONS, options.access)
    requireRecipients('store', ['orders'], options.notify)
    // Places are the location plugin's, optional:
    // read by slug where the site has them.
    const places = Boolean(
      payloadConfig.collections?.some(({ slug }) => slug === LOCATIONS_SLUG),
    )
    if (options.payAtPickup && !places) {
      throw new Error(
        `store: payment at pickup is taken at a location, and there is no collection with slug "${LOCATIONS_SLUG}". List locationPlugin() before this one, or leave \`payAtPickup\` off.`,
      )
    }
    // A product's `meta` group is plugin-seo's fields, there where it runs.
    const seo = Boolean(plugins[SEO_PLUGIN_SLUG])
    const resolved = { ...resolveStoreOptions(options), places, seo }
    storeOptionsStore.remember(payloadConfig, resolved)
    requireCollections('store', payloadConfig, resolved.slugs)
    mergeTranslations(payloadConfig, translations)
    const { currency, disabled, payAtPickup, slugs, weightUnit } = resolved

    // The card always; payment when collected where the site takes it.
    const paymentMethods = [
      storeStripeAdapter(currency.code),
      ...(payAtPickup ? [pickupAdapter(currency.code)] : []),
    ]

    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      // Read by anyone: the stamps are staff's.
      staffOnlyAuthorship(
        await withOverride('store', categories, resolved.overrides.categories),
      ),
      staffOnlyAuthorship(
        await withOverride(
          'store',
          productCollections(resolved),
          resolved.overrides.productCollections,
        ),
      ),
      await withOverride(
        'store',
        coupons(resolved),
        resolved.overrides.coupons,
      ),
    ]
    payloadConfig.globals = [
      ...(payloadConfig.globals ?? []),
      await withGlobalOverride(
        storeSettings(weightUnit),
        resolved.overrides.storeSettings,
      ),
    ]
    if (places) locationsStore(payloadConfig, { hooks: !disabled })
    usersStore(payloadConfig, slugs.users)
    // The hold's clock: the capture on the sixth day, the reminders on the
    // third and fifth, the lapse after a decline. Queued per order, run by
    // the site's job runner. Kept when disabled: each task's slug is a value
    // of Payload's jobs table.
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        captureHoldTask as never,
        remindStaffTask as never,
        lapseOrderTask as never,
        deleteAbandonedCheckoutsTask as never,
      ],
    }

    // A collection of the site's own may be called `addresses` too.
    const ownAddresses = (payloadConfig.collections ?? []).find(
      ({ slug }) => slug === 'addresses',
    )
    // The ecommerce plugin adds its payment routes to this list in place.
    const appEndpoints = new Set(payloadConfig.endpoints ?? [])
    const configured = ecommercePlugin({
      // The plugin has one "admin" for every collection it makes. Here that
      // is whoever keeps the store's rules, which is what
      // its carts and the writing of a transaction fall to; the
      // collections with a job of their own (products, orders) get their
      // rules from the overrides below. Each function asks the
      // site's permissions.
      access: {
        isAdmin: canManage,
        isAuthenticated: ({ req }) => Boolean(req.user),
        // A user's id is the customer id: the auth collection is the
        // plugin's customers.
        isDocumentOwner: ({ req }) =>
          req.user ? { customer: { equals: req.user.id } } : false,
        publicAccess: () => true,
        // An order's list of transactions: whoever works orders.
        adminOnlyFieldAccess: ordersFieldLevel,
        adminOrPublishedStatus: draftsOrPublished,
      },
      // One identity record: the plugin's customer collection is the site's
      // auth collection.
      customers: { slug: slugs.users },
      // One address book: a member ships to an address on their profile,
      // or one given at checkout, as a guest does.
      addresses: false,
      // A guest shops as the ecommerce plugin has it: a cart opened with no
      // account carries a secret, and its order carries the address the guest
      // gives.
      carts: {
        allowGuestCarts: true,
        cartsCollectionOverride: asCart(cartsOverride(currency.code)),
      },
      products: {
        productsCollectionOverride: asProduct(productsOverride(resolved)),
        variants: {
          variantsCollectionOverride: asProduct(variantsOverride(resolved)),
          variantTypesCollectionOverride: asCatalogList(variantTypesOverride),
          variantOptionsCollectionOverride: asCatalogList(
            variantOptionsOverride,
          ),
        },
      },
      orders: {
        ordersCollectionOverride: asOrders(ordersOverride(resolved)),
      },
      transactions: {
        transactionsCollectionOverride: asTransactions(
          transactionsOverride(resolved),
        ),
      },
      currencies: {
        defaultCurrency: currency.code,
        supportedCurrencies: [currency],
      },
      payments: { paymentMethods },
    })(payloadConfig)
    // The plugin may hand its config back asynchronously.
    const config = withoutAddressBook(await configured, ownAddresses)

    // A disabled plugin still adds its collections and fields, so the
    // database schema stays the same, as in Payload's plugin template. The
    // ecommerce plugin has no such option, so it runs with the same payment
    // methods, which name a transaction's fields, and its routes are taken
    // off again.
    if (disabled) {
      return {
        ...config,
        collections: config.collections?.map((collection) =>
          ECOMMERCE_SLUGS.has(collection.slug) ? inert(collection) : collection,
        ),
        endpoints: config.endpoints?.filter((endpoint) =>
          appEndpoints.has(endpoint),
        ),
      }
    }

    // A row lock refuses where no transaction opens; said at boot.
    const { onInit: earlier } = config
    config.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'store')
    }
    // The payment plugin's, in any site: the processor's events on its
    // route, and an order paid when collected as a target of its inbox.
    registerStripeWebhooks(config, 'store', STORE_STRIPE_WEBHOOKS)
    registerRefunds(config, storeRefunds)
    if (payAtPickup) {
      registerAllocationTargets(config, [storeOrdersTarget])
    }
    return guardPaymentEndpoints(paymentMethods)(config)
  },
})

/** The ecommerce plugin's collections, which a disabled plugin keeps inert. */
const ECOMMERCE_SLUGS: ReadonlySet<string> = new Set([
  PRODUCTS_SLUG,
  VARIANTS_SLUG,
  VARIANT_TYPES_SLUG,
  VARIANT_OPTIONS_SLUG,
  CARTS_SLUG,
  ORDERS_SLUG,
  TRANSACTIONS_SLUG,
])

/** Returns `fields` with each `ui` field, an admin component, turned off. */
const withoutComponents = (fields: Field[]): Field[] =>
  fields.map((field): Field => {
    if (field.type === 'ui') {
      return { ...field, admin: { ...field.admin, disabled: true } }
    }
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: withoutComponents(tab.fields),
        })),
      }
    }
    if (fieldHasSubFields(field)) {
      return { ...field, fields: withoutComponents(field.fields) } as Field
    }
    return field
  })

/**
 * Returns a collection of a disabled plugin with its fields and hooks but no
 * endpoint and no admin component; its documents can still be read and edited.
 */
const inert = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: [],
  fields: withoutComponents(collection.fields),
})

/**
 * The config without the ecommerce plugin's `addresses` collection and its
 * entry in the generated types, which Payload 4.0.0-beta.14 adds even with
 * `addresses: false`; a site's own collection of that name (`kept`) stays.
 */
// shortcut: Payload 4.0.0-beta.14's `sanitizePluginConfig` turns `addresses: false` into an object, so the collection is added anyway, remove once Payload honors `false`.
const withoutAddressBook = (
  config: Config,
  kept: CollectionConfig | undefined,
): Config => ({
  ...config,
  collections: (config.collections ?? []).filter(
    (collection) => collection.slug !== 'addresses' || collection === kept,
  ),
  typescript: {
    ...config.typescript,
    schema: [
      ...(config.typescript?.schema ?? []),
      // shortcut: the same Payload bug lists `addresses` in the generated types, remove with the filter above.
      ({ jsonSchema }) => {
        const listed = jsonSchema.properties?.ecommerce?.properties
          ?.collections as
          | undefined
          | { properties?: Record<string, unknown>; required?: unknown }
        if (!kept && listed?.properties) {
          delete listed.properties.addresses
          if (Array.isArray(listed.required)) {
            listed.required = listed.required.filter(
              (slug) => slug !== 'addresses',
            )
          }
        }
        return jsonSchema
      },
    ],
  },
})
