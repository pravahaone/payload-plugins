import type { Currency } from '@payloadcms/plugin-ecommerce/types'
import type {
  BasePayload,
  CollectionSlug,
  GlobalConfig,
  Payload,
  PayloadRequest,
} from 'payload'

import {
  defineOptionsStore,
  type Revalidate,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

import { currencyFor } from './lib/currency'

/** The same for the global the plugin makes. */
export type GlobalOverride = (args: {
  defaultGlobal: GlobalConfig
}) => GlobalConfig | Promise<GlobalConfig>

/** `defaultGlobal` as the site's override returns it; a renamed one is refused. */
export const withGlobalOverride = async (
  defaultGlobal: GlobalConfig,
  override: GlobalOverride | undefined,
): Promise<GlobalConfig> => {
  const global = override ? await override({ defaultGlobal }) : defaultGlobal
  if (global.slug !== defaultGlobal.slug) {
    throw new Error(
      `store: the override of "${defaultGlobal.slug}" renames it "${global.slug}"; other plugins name it by its slug.`,
    )
  }
  return global
}

/**
 * A permission the site gives: may the request's person do this? Asked
 * with the person and the config alone and answered at once, so a site
 * passes the same function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who manages the store: required, as ecommerce's staff access is. */
export type StoreAccess = {
  /** Creates and changes what is sold: products, variants, categories, collections. */
  manageProducts: Permission
  /** Changes the stock counts. */
  manageInventory: Permission
  /** Manages the store's settings, coupons, shipping, and anyone's carts. */
  manageStoreSettings: Permission
  /** Reads, fulfills, settles and refunds orders. */
  manageOrders: Permission
}

/** The addresses told of something, read when it happens. */
export type Recipients = (args: {
  payload: Payload
  req?: PayloadRequest
}) => Promise<readonly string[]> | readonly string[]

/** The terms of use in force: their version label, where they have one, and the id of the published text's version. */
export type PublishedTerms = {
  version: null | string
  versionId: number | string
}

/** Where the terms in force come from, supplied by the site. */
export type TermsVersionSource = (
  payload: BasePayload,
) => Promise<null | PublishedTerms>

/** The unit every weight in the store is entered and priced in. */
export type WeightUnit = 'g' | 'oz'

/**
 * The plugin's options, set by the site. The ecommerce
 * plugin beneath is not re-exposed; `overrides` reaches the store's own.
 */
export type StoreOptions = {
  /** Who works the store; a customer keeps their own carts and orders whatever it says. */
  access: StoreAccess
  captcha?: {
    /**
     * The site's captcha check on a guest's payment before it is opened:
     * the token the page sent and the action it was minted for, which
     * refuses with `ok: false`. None leaves the form unchecked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /** The one currency the store sells in, an ISO 4217 code (the site's `currency`), prices in its smallest unit. Default `USD`. */
  currency?: string
  /**
   * The terms of use in force, read when a payment is started: while it
   * answers them, labeled or not, every order needs the buyer's tick and
   * records the version accepted. None, or `null`, asks nothing.
   */
  currentTermsVersion?: TermsVersionSource
  /**
   * Whether the plugin adds only what shapes the database: its collections
   * and the ecommerce plugin's, its global, its fields on accounts and
   * locations, and its jobs' tasks. No route, endpoint, admin component,
   * start-up warning or Stripe event handler, and saving an order charges,
   * refunds and mails nothing. Of the tasks, only the daily deletion of
   * abandoned checkouts still runs, since the buyers' details are kept.
   * @default false
   */
  disabled?: boolean
  /** Who is told of an order to fulfill, a hold to charge, a card payment that did not match: an empty list tells nobody. */
  notify: { orders: Recipients }
  /** The store's own collections and global as the site would have them, slug aside. */
  overrides?: {
    categories?: CollectionOverride
    coupons?: CollectionOverride
    productCollections?: CollectionOverride
    storeSettings?: GlobalOverride
  }
  /**
   * Whether an order collected in person may be paid then, by any means, as
   * staff record; shipping is paid by card. Off by
   * default; it needs the location plugin's locations, and refuses the boot
   * without them.
   */
  payAtPickup?: boolean
  /**
   * The site's collections: the accounts customers are, which gain the cart
   * join, and the uploads a product's images come from.
   */
  slugs?: { media?: CollectionSlug; users?: CollectionSlug }
  /** How the site refreshes what it cached of a page that changed, by path and by tag; none purges nothing. */
  revalidate?: Revalidate
  /** How long data that is not a record is kept. */
  retention?: {
    /** Days a checkout that was never paid keeps the buyer's details, and a cart never ordered is kept, then each is deleted; 30 unless said, `false` to keep. */
    abandonedCheckoutDays?: false | number
    /** Days the link in a guest's order mail opens the order, from when it was placed; 90 unless said, `false` for no end. */
    guestOrderLinkDays?: false | number
  }
  /**
   * The one unit weights and shipping bands are entered in, never converted.
   * @default 'g'
   */
  weightUnit?: WeightUnit
}

/** Every option with its default applied. */
export type ResolvedStoreOptions = {
  access: StoreAccess
  captcha: { verify: NonNullable<StoreOptions['captcha']>['verify'] }
  currency: Currency
  currentTermsVersion: TermsVersionSource
  /** Whether the plugin adds only what shapes the database. */
  disabled: boolean
  notify: StoreOptions['notify']
  overrides: NonNullable<StoreOptions['overrides']>
  payAtPickup: boolean
  /** Whether the site has the location plugin's `locations`, where an order is collected and stock is kept. */
  places: boolean
  /** Whether the site runs `@payloadcms/plugin-seo`, whose `meta` group a product then carries. */
  seo: boolean
  retention: {
    abandonedCheckoutDays: false | number
    guestOrderLinkDays: false | number
  }
  revalidate: Revalidate | undefined
  slugs: { media: CollectionSlug; users: CollectionSlug }
  weightUnit: WeightUnit
}

/** The plugin's `Currency` for a three-letter code, or `USD`; anything else stops the boot. */
const storeCurrencyOf = (code: string | undefined): Currency => {
  if (code === undefined) return currencyFor('USD')
  if (!/^[A-Za-z]{3}$/.test(code.trim())) {
    throw new Error(
      `store: currency must be a three-letter currency code such as USD, not ${code}.`,
    )
  }
  return currencyFor(code)
}

/** The options as the plugin uses them: each with its default. */
export const resolveStoreOptions = (
  options: StoreOptions,
): ResolvedStoreOptions => ({
  access: options.access,
  captcha: { verify: options.captcha?.verify },
  currency: storeCurrencyOf(options.currency),
  currentTermsVersion:
    options.currentTermsVersion ?? (() => Promise.resolve(null)),
  disabled: options.disabled ?? false,
  notify: options.notify,
  overrides: options.overrides ?? {},
  payAtPickup: options.payAtPickup ?? false,
  // The plugin reads these two off the site's collections and plugins.
  places: true,
  retention: {
    abandonedCheckoutDays: options.retention?.abandonedCheckoutDays ?? 30,
    guestOrderLinkDays: options.retention?.guestOrderLinkDays ?? 90,
  },
  revalidate: options.revalidate,
  seo: true,
  slugs: {
    media: options.slugs?.media ?? 'media',
    users: options.slugs?.users ?? 'users',
  },
  weightUnit: options.weightUnit ?? 'g',
})

const KEY = 'pravaha.store'

/** The resolved options, kept on the config and never on a process global. */
export const storeOptionsStore = defineOptionsStore<ResolvedStoreOptions>(
  KEY,
  // Where the plugin is not installed, nobody works the store or is told.
  () =>
    resolveStoreOptions({
      access: {
        manageProducts: () => false,
        manageInventory: () => false,
        manageStoreSettings: () => false,
        manageOrders: () => false,
      },
      notify: { orders: () => [] },
    }),
)

/**
 * Returns the plugin's options as it resolved them, or the defaults where it
 * has not run.
 */
export const storeOptions = storeOptionsStore.read

/** Returns the currency an order was taken in: its own, else the store's. */
export const orderCurrencyOf = (
  order: { currency?: null | string },
  source: Parameters<typeof storeOptions>[0],
): string => order.currency ?? storeOptions(source).currency.code
