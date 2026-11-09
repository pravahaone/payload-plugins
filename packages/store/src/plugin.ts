import { ecommercePlugin } from '@payloadcms/plugin-ecommerce'
import { definePlugin, type Config } from 'payload'

import {
  PAYMENT_PLUGIN_SLUG,
  registerAllocationTargets,
  registerRefunds,
  registerStripeWebhooks,
} from '@pravahaone/payload-payment'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  requirePermissions,
  requireRecipients,
  warnWithoutTransactions,
} from '@pravahaone/shared/payload'

import {
  asCart,
  asCatalogList,
  asCustomersOwn,
  asOrders,
  asProduct,
  asTransactions,
  canManage,
  draftsOrPublished,
  isCustomerFieldLevel,
  ordersFieldLevel,
} from './access/predicates'
import { categories } from './collections/categories'
import { coupons } from './collections/coupons'
import {
  addressesOverride,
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
import { captureHoldTask, lapseOrderTask, remindStaffTask } from './jobs/hold'
import { locationsStore } from './locations/extend'
import {
  resolveStoreOptions,
  storeOptionsStore,
  withGlobalOverride,
  withOverride,
  type ResolvedStoreOptions,
  type StoreOptions,
} from './options'
import { guardPaymentEndpoints } from './payments/endpoints'
import { storeOrdersTarget } from './payments/inbox-target'
import { pickupAdapter } from './payments/pickup'
import { storeStripeAdapter } from './payments/stripe'
import { STORE_STRIPE_WEBHOOKS, storeRefunds } from './payments/webhooks'
import { STORE_PERMISSIONS } from './roles'
import { LOCATIONS_SLUG } from './slugs'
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
    // A row lock refuses where no transaction opens; said at boot.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'store')
    }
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
    requireAppCollections(payloadConfig, resolved)
    mergeTranslations(payloadConfig, translations)
    const { currency, payAtPickup, slugs, weightUnit } = resolved

    // The card always; payment when collected where the site takes it.
    const paymentMethods = [
      storeStripeAdapter(currency.code),
      ...(payAtPickup ? [pickupAdapter(currency.code)] : []),
    ]

    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      await withOverride(categories, resolved.overrides.categories),
      await withOverride(
        productCollections(resolved),
        resolved.overrides.productCollections,
      ),
      await withOverride(coupons(resolved), resolved.overrides.coupons),
    ]
    payloadConfig.globals = [
      ...(payloadConfig.globals ?? []),
      await withGlobalOverride(
        storeSettings(weightUnit),
        resolved.overrides.storeSettings,
      ),
    ]
    if (places) locationsStore(payloadConfig)
    usersStore(payloadConfig, slugs.users)
    // The payment plugin's, in any site: the processor's events on its
    // route, and an order paid when collected as a target of its inbox.
    registerStripeWebhooks(payloadConfig, 'store', STORE_STRIPE_WEBHOOKS)
    registerRefunds(payloadConfig, storeRefunds)
    if (payAtPickup) {
      registerAllocationTargets(payloadConfig, [storeOrdersTarget])
    }
    // The hold's clock: the capture on the sixth day, the reminders on the
    // third and fifth, the lapse after a decline. Queued per order, run by
    // the site's job runner.
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        captureHoldTask as never,
        remindStaffTask as never,
        lapseOrderTask as never,
      ],
    }

    const configured = ecommercePlugin({
      // The plugin has one "admin" for every collection it makes. Here that
      // is whoever keeps the store's rules, which is what
      // its carts, addresses and the writing of a transaction fall to; the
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
        isCustomer: isCustomerFieldLevel,
        publicAccess: () => true,
        // An order's list of transactions: whoever works orders.
        adminOnlyFieldAccess: ordersFieldLevel,
        adminOrPublishedStatus: draftsOrPublished,
      },
      // One identity record: the plugin's customer collection is the site's
      // auth collection.
      customers: { slug: slugs.users },
      addresses: {
        addressesCollectionOverride: asCustomersOwn(addressesOverride),
      },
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
    return configured instanceof Promise
      ? configured.then(guardPaymentEndpoints(paymentMethods))
      : guardPaymentEndpoints(paymentMethods)(configured)
  },
})

/**
 * The site's collections the plugin points at must be in the config when it
 * runs: under Pravaha `pravaha()` adds them before it; another site lists
 * its own, or names them in `slugs`.
 */
const requireAppCollections = (
  payloadConfig: Config,
  { slugs }: ResolvedStoreOptions,
) => {
  const present = new Set((payloadConfig.collections ?? []).map((c) => c.slug))
  for (const [role, slug] of Object.entries(slugs)) {
    if (present.has(slug)) continue
    throw new Error(
      `store: the ${role} collection "${slug}" is not in the config. List the plugin after the one that adds it, or name the app's collection in the "slugs.${role}" option.`,
    )
  }
}
