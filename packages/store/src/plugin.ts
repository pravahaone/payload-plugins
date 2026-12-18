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
import { getSiteCountry } from '@pravahaone/shared'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertCollectionsPresent,
  assertPermissionsGiven,
  assertRecipientsGiven,
  restrictAuthorshipToStaff,
  warnWithoutTransactions,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import {
  applyCartAccess,
  applyCatalogListAccess,
  applyOrderAccess,
  applyProductAccess,
  applyTransactionAccess,
  canManageStoreSettings,
  canReadProducts,
  canManageOrdersField,
} from './access/predicates'
import { categories } from './collections/categories'
import { createCouponsCollection } from './collections/create-coupons-collection'
import { createProductCollectionsCollection } from './collections/create-product-collections-collection'
import {
  cartsOverride,
  ordersOverride,
  transactionsOverride,
} from './collections/orders'
import { productsOverride } from './collections/products'
import {
  variantOptionsOverride,
  variantsOverride,
  variantTypesOverride,
} from './collections/variants'
import { orderAddressFields } from './fields/order-address-fields'
import { deleteAbandonedCheckoutsTask } from './jobs/abandoned-checkouts'
import {
  captureHoldTask,
  cancelLapsedOrderTask,
  remindStaffTask,
} from './jobs/hold'
import { extendLocationsForStore } from './locations/extend-locations-for-store'
import {
  resolveStoreOptions,
  storeOptionsStore,
  type StoreOptions,
} from './options'
import {
  keepPaymentRefusal,
  overridePaymentEndpoints,
} from './payments/endpoints'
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
import { extendUsersForStore } from './users/extend-users-for-store'

/** The slug the plugin registers under, by which other plugins find it. */
const STORE_PLUGIN_SLUG = '@pravahaone/payload-store'

const SEO_PLUGIN_SLUG = '@payloadcms/plugin-seo'

declare module 'payload' {
  interface RegisteredPlugins {
    [STORE_PLUGIN_SLUG]: StoreOptions
  }
}

/**
 * Adds a store to a Payload app on top of the ecommerce plugin: products with
 * variants, carts, orders and transactions, plus the plugin's own product
 * collections, categories and coupons. Shipping rates, tax rates and the
 * volume discount are options. A customer is an account where there is one;
 * a guest's cart is opened by its secret, and their order carries the
 * address they give. Payment is the ecommerce plugin's Stripe adapter with
 * this plugin's own steps.
 *
 * Requires the payment plugin, which holds the Stripe client, the account's
 * Stripe customer, the webhook route and the payments inbox; throws at
 * start-up without it. With the location plugin, stock is counted per
 * location and an order may be collected at one; without it, the store ships
 * and counts no stock. A product carries the SEO plugin's `meta` group where
 * the app runs that plugin. Runs after the plugins whose collections it
 * extends (accounts, locations) and before the search and translation plugins.
 *
 * @example
 * ```ts
 * plugins: [
 *   paymentPlugin({ ... }),
 *   storePlugin({
 *     access: {
 *       manageInventory: ({ req }) => req.user?.role === 'admin',
 *       manageOrders: ({ req }) => req.user?.role === 'admin',
 *       manageProducts: ({ req }) => req.user?.role === 'admin',
 *       manageStoreSettings: ({ req }) => req.user?.role === 'admin',
 *     },
 *     currency: 'EUR',
 *     notify: { orders: () => ['orders@example.org'] },
 *   }),
 * ]
 * ```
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
    assertPermissionsGiven('store', STORE_PERMISSIONS, options.access)
    assertRecipientsGiven('store', ['orders'], options.notify)
    // The location plugin is optional: its collection is read by slug where
    // the app has it.
    const places = Boolean(
      payloadConfig.collections?.some(({ slug }) => slug === LOCATIONS_SLUG),
    )
    if (options.payAtPickup && !places) {
      throw new Error(
        `store: payment at pickup is taken at a location, and there is no collection with slug "${LOCATIONS_SLUG}". List locationPlugin() before this one, or leave \`payAtPickup\` off.`,
      )
    }
    // A product carries the SEO plugin's `meta` group where the app runs it.
    const seo = Boolean(plugins[SEO_PLUGIN_SLUG])
    // A shipping rate's label is checked in the app's default locale.
    const defaultLocale = payloadConfig.localization
      ? payloadConfig.localization.defaultLocale
      : 'en'
    const resolved = {
      ...resolveStoreOptions(options, defaultLocale),
      country: getSiteCountry({ config: payloadConfig }) ?? 'US',
      places,
      seo,
    }
    storeOptionsStore.remember(payloadConfig, resolved)
    assertCollectionsPresent('store', payloadConfig, resolved.slugMap)
    mergeTranslations(payloadConfig, translations)
    const { currency, disabled, payAtPickup, slugMap: slugs } = resolved

    // Card payment always; payment on collection where the app takes it.
    const paymentMethods = [
      storeStripeAdapter(currency.code),
      ...(payAtPickup ? [pickupAdapter(currency.code)] : []),
    ].map(keepPaymentRefusal)

    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      // Read by anyone, so who created or changed a document is shown to
      // staff alone.
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'store',
          categories,
          resolved.overrides.categories,
        ),
      ),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'store',
          createProductCollectionsCollection(resolved),
          resolved.overrides.productCollections,
        ),
      ),
      await applyCollectionOverride(
        'store',
        createCouponsCollection(resolved),
        resolved.overrides.coupons,
      ),
    ]
    if (places) extendLocationsForStore(payloadConfig, { hooks: !disabled })
    extendUsersForStore(payloadConfig, slugs.users)
    // The hold's jobs, queued per order: the capture on the sixth day, the
    // reminders on the third and fifth, the cancellation after a decline. The
    // app's job runner runs them. Registered when disabled too, since each
    // task's slug is a value in Payload's jobs table.
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        captureHoldTask as never,
        remindStaffTask as never,
        cancelLapsedOrderTask as never,
        deleteAbandonedCheckoutsTask as never,
      ],
    }

    // A collection of the app's own may be called `addresses` too.
    const ownAddresses = (payloadConfig.collections ?? []).find(
      ({ slug }) => slug === 'addresses',
    )
    // The ecommerce plugin adds its payment routes to this list in place.
    const appEndpoints = new Set(payloadConfig.endpoints ?? [])
    const configured = ecommercePlugin({
      // The ecommerce plugin has one "admin" for every collection it makes.
      // Here that is whoever holds `manageStoreSettings`, who manages carts
      // and writes transactions; products and orders get their own rules
      // from the overrides below.
      access: {
        isAdmin: canManageStoreSettings,
        isAuthenticated: ({ req }) => Boolean(req.user),
        // A user's id is the customer id: the auth collection is the
        // ecommerce plugin's customers collection.
        isDocumentOwner: ({ req }) =>
          req.user ? { customer: { equals: req.user.id } } : false,
        publicAccess: () => true,
        // An order's list of transactions: whoever manages orders.
        adminOnlyFieldAccess: canManageOrdersField,
        adminOrPublishedStatus: canReadProducts,
      },
      // The ecommerce plugin's customers are the app's auth collection.
      customers: { slug: slugs.users },
      // An order's `shippingAddress` and a transaction's `billingAddress`
      // are the fields plugin's address, as every address in the app is.
      addresses: {
        addressFields: () => orderAddressFields(resolved.country),
      },
      // A guest shops as the ecommerce plugin has it: a cart opened with no
      // account carries a secret, and its order carries the address the guest
      // gives.
      carts: {
        allowGuestCarts: true,
        cartsCollectionOverride: applyCartAccess(cartsOverride(currency.code)),
      },
      products: {
        productsCollectionOverride: applyProductAccess(
          productsOverride(resolved),
        ),
        variants: {
          variantsCollectionOverride: applyProductAccess(
            variantsOverride(resolved),
          ),
          variantTypesCollectionOverride:
            applyCatalogListAccess(variantTypesOverride),
          variantOptionsCollectionOverride: applyCatalogListAccess(
            variantOptionsOverride,
          ),
        },
      },
      orders: {
        ordersCollectionOverride: applyOrderAccess(ordersOverride(resolved)),
      },
      transactions: {
        transactionsCollectionOverride: applyTransactionAccess(
          transactionsOverride(resolved),
        ),
      },
      currencies: {
        defaultCurrency: currency.code,
        supportedCurrencies: [currency],
      },
      payments: { paymentMethods },
    })(payloadConfig)
    // The ecommerce plugin may return its config as a promise.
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

    // The plugin locks rows, which needs transactions: warn at start-up where
    // the database opens none.
    const { onInit: earlier } = config
    config.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'store')
    }
    // Registered with the payment plugin: the Stripe event handlers, refunds,
    // and, with payment on collection, the orders as a payments inbox target.
    registerStripeWebhooks(config, 'store', STORE_STRIPE_WEBHOOKS)
    registerRefunds(config, storeRefunds)
    if (payAtPickup) {
      registerAllocationTargets(config, [storeOrdersTarget])
    }
    return overridePaymentEndpoints(paymentMethods)(config)
  },
})

/**
 * The ecommerce plugin's collections, which a disabled plugin keeps with no
 * endpoint and no admin component.
 */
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
 * Returns the config without the ecommerce plugin's `addresses` collection,
 * its address book, and without that collection's entry in the generated
 * types: a member's saved addresses are the ones on their account, which the
 * checkout reads. An app's own collection of that name (`kept`) stays.
 */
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
