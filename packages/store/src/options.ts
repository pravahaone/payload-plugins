import type { Currency } from '@payloadcms/plugin-ecommerce/types'
import type {
  BasePayload,
  CollectionSlug,
  Payload,
  PayloadRequest,
} from 'payload'

import { getSubdivisionKey } from '@pravahaone/payload-fields/address'
import { COUNTRY_CODES } from '@pravahaone/payload-fields/countries'
import type { LocalizedLabel } from '@pravahaone/shared'
import {
  defineOptionsStore,
  type Revalidate,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

import { createCurrency } from './lib/currency'

/**
 * A permission the app gives: a function that answers whether the request's
 * person may do something. It is called with the person and the config
 * alone and answers at once, so the app can pass the same function where
 * Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** The permissions that decide who manages the store. */
export type StoreAccess = {
  /**
   * Whether the person may create and change what is sold: products,
   * variants, categories and product collections.
   */
  manageProducts: Permission
  /** Whether the person may change the stock counts. */
  manageInventory: Permission
  /**
   * Whether the person may manage coupons and anyone's carts, write payment
   * records and delete an order.
   */
  manageStoreSettings: Permission
  /** Whether the person may read, fulfill, settle and refund orders. */
  manageOrders: Permission
}

/** A function that returns the email addresses to tell, called each time. */
export type Recipients = (args: {
  payload: Payload
  req?: PayloadRequest
}) => Promise<readonly string[]> | readonly string[]

/**
 * The terms of use in force: their version label, where they have one, and
 * the id of the published text's version.
 */
export type PublishedTerms = {
  version: null | string
  versionId: number | string
}

/**
 * A function, given by the app, that returns the terms of use in force, or
 * null when none are published.
 */
export type TermsVersionSource = (
  payload: BasePayload,
) => Promise<null | PublishedTerms>

/** The unit every weight in the store is entered and priced in. */
export type WeightUnit = 'g' | 'oz'

/**
 * One tax rate the store charges, by the order's destination and the
 * product's tax class.
 */
export type StoreTaxRate = {
  /** The destination's country, a two-letter ISO 3166-1 code such as `US`. */
  country: string
  /**
   * A state or province of the country, by its code such as `IL`; none
   * covers the whole country.
   */
  region?: string
  /**
   * The tax class it is for, a code such as `reduced` that a product
   * names; none is the standard rate.
   */
  taxClass?: string
  /** The percentage, from 0 to 100. */
  percent: number
}

/** One shipping rate: the countries it covers and its weight bands. */
export type StoreShippingRate = {
  /**
   * What the customer reads as the shipping line: one string, or a record
   * by locale (`{ en: 'Standard post', es: 'Correo ordinario' }`), read in
   * the customer's locale, else the app's default one. Not empty in the
   * default locale.
   */
  label: LocalizedLabel
  /**
   * The two-letter codes of the countries it covers; none covers every
   * country no other rate names.
   */
  countries?: string[]
  /**
   * A discounted subtotal at or above this ships free, a whole amount in
   * the smallest unit of the currency.
   */
  freeAbove?: number
  /**
   * The weight bands, at least one, by rising `upTo`: the cart's weight
   * falls in the first band it fits. `upTo` is in the store's weight unit,
   * at least 1; `amount` is a whole amount in the smallest unit of the
   * currency. A cart heavier than the last band cannot ship there.
   */
  bands: { upTo: number; amount: number }[]
}

/** One tier of the storewide volume discount. */
export type StoreVolumeTier = {
  /**
   * The subtotal it starts at, in the smallest unit of the currency,
   * above 0.
   */
  threshold: number
  /** The percentage taken off the whole order, from 0 to 100. */
  percent: number
}

/**
 * The store plugin's options, set in the app's config. The options of the
 * ecommerce plugin it wraps are not exposed; `overrides` changes this
 * plugin's own collections.
 */
export type StoreOptions = {
  /**
   * The permissions for staff work. A customer reaches their own carts and
   * orders whatever they answer.
   */
  access: StoreAccess
  captcha?: {
    /**
     * The app's captcha check on a guest's payment, before it is opened. It
     * takes the token the page sent and the action the token was issued for,
     * and refuses with `ok: false`. Without it, no payment is checked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * The one currency the store sells in, an ISO 4217 code; prices are in its
   * smallest unit.
   * @default 'USD'
   */
  currency?: string
  /**
   * A function that returns the terms of use in force, read when a payment is
   * started. While it returns terms, labeled or not, every order needs the
   * buyer's acceptance and records the version accepted. Without it, or when
   * it returns `null`, nothing is asked.
   */
  currentTermsVersion?: TermsVersionSource
  /**
   * Whether the plugin adds only what shapes the database: its collections
   * and the ecommerce plugin's, its fields on accounts and
   * locations, and its jobs' tasks. No route, endpoint, admin component,
   * start-up warning or Stripe event handler, and saving an order charges,
   * refunds and mails nothing. Of the tasks, only the daily deletion of
   * abandoned checkouts still runs, since the buyers' details are kept.
   * @default false
   */
  disabled?: boolean
  /** Who is told of what happens in the store. */
  notify: {
    /**
     * The addresses told of an order to fulfill, a hold to charge, a card
     * payment that did not match and a disputed payment; an empty list tells
     * nobody.
     */
    orders: Recipients
  }
  /**
   * The app's overrides of the plugin's own collections, each of which may
   * change anything but the slug.
   */
  overrides?: {
    /** The override of the `categories` collection. */
    categories?: CollectionOverride
    /** The override of the `coupons` collection. */
    coupons?: CollectionOverride
    /** The override of the `product-collections` collection. */
    productCollections?: CollectionOverride
  }
  /**
   * Whether an order collected in person may be paid on collection, by any
   * means staff record; a shipped order is paid by card. Needs the location
   * plugin; without it, the plugin throws at start-up.
   * @default false
   */
  payAtPickup?: boolean
  /**
   * Whether the prices already hold the tax, as they do where prices are
   * shown with VAT: the tax is then taken out of them for the order's tax
   * line rather than added. Changing it takes a new deployment.
   * @default false
   */
  pricesIncludeTax?: boolean
  /** The slugs of the app's collections that the plugin uses. */
  slugMap?: {
    /**
     * The upload collection a product's images come from.
     * @default 'media'
     */
    media?: CollectionSlug
    /**
     * The auth collection of the customers' accounts, which gains the `cart`
     * join.
     * @default 'users'
     */
    users?: CollectionSlug
  }
  /**
   * The app's functions that drop what it cached of a changed page, by path
   * and by tag; without them, nothing is dropped.
   */
  revalidate?: Revalidate
  /** How long abandoned checkouts and guest order links last. */
  retention?: {
    /**
     * The days a checkout that was never paid keeps the buyer's details, and
     * a cart never ordered is kept, before each is deleted; `false` keeps
     * them.
     * @default 30
     */
    abandonedCheckoutDays?: false | number
    /**
     * The days the link in a guest's order email opens the order, from when
     * it was placed; `false` for no end.
     * @default 90
     */
    guestOrderLinkDays?: false | number
  }
  /**
   * The shipping rates by country and weight. A country is in one rate at
   * most, and one rate at most names no countries. Without any, no order can
   * be shipped, only collected. Changing them takes a new deployment.
   * @default []
   */
  shippingRates?: StoreShippingRate[]
  /**
   * The tax rates by the order's destination: the shipping address's
   * country and region, or the pickup location's. A region's rate wins over
   * its country's, and a tax class's over the standard rate; a destination
   * with no rate is taxed at nothing. One rate at most for each country,
   * region and tax class. Changing them takes a new deployment.
   * @default []
   */
  taxRates?: StoreTaxRate[]
  /**
   * The storewide volume discount: the highest tier a cart's subtotal
   * reaches comes off the whole order, once. Thresholds rise from one tier
   * to the next. Changing them takes a new deployment.
   * @default []
   */
  volumeTiers?: StoreVolumeTier[]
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
  /**
   * The app's country (`admin.custom.country`), else `US`: an order's
   * address that names no country is held to its rules.
   */
  country: string
  currency: Currency
  currentTermsVersion: TermsVersionSource
  /** Whether the plugin adds only what shapes the database. */
  disabled: boolean
  notify: StoreOptions['notify']
  overrides: NonNullable<StoreOptions['overrides']>
  payAtPickup: boolean
  pricesIncludeTax: boolean
  /**
   * Whether the app has the location plugin's `locations`, where an order is
   * collected and stock is kept.
   */
  places: boolean
  /**
   * Whether the app runs `@payloadcms/plugin-seo`, whose `meta` group a
   * product then carries.
   */
  seo: boolean
  retention: {
    abandonedCheckoutDays: false | number
    guestOrderLinkDays: false | number
  }
  revalidate: Revalidate | undefined
  shippingRates: StoreShippingRate[]
  slugMap: { media: CollectionSlug; users: CollectionSlug }
  taxRates: StoreTaxRate[]
  volumeTiers: StoreVolumeTier[]
  weightUnit: WeightUnit
}

/**
 * Returns the ecommerce plugin's `Currency` for a three-letter code, or `USD`
 * when none is given; throws at start-up on anything else.
 */
const resolveStoreCurrency = (code: string | undefined): Currency => {
  if (code === undefined) return createCurrency('USD')
  if (!/^[A-Za-z]{3}$/.test(code.trim())) {
    throw new Error(
      `store: currency must be a three-letter currency code such as USD, not ${code}.`,
    )
  }
  return createCurrency(code)
}

/** Returns whether `value` is a number from 0 to 100. */
const isPercent = (value: unknown): boolean =>
  typeof value === 'number' && value >= 0 && value <= 100

/** Returns a value as a message quotes it: a string in quotes, else as is. */
const shown = (value: unknown): string =>
  typeof value === 'string' ? `"${value}"` : String(value)

/** Returns a rate's country, region and tax class as pricing compares them. */
const rateKey = ({ country, region, taxClass }: StoreTaxRate): string =>
  [
    country.toUpperCase(),
    region?.trim().toUpperCase() ?? '',
    taxClass?.trim().toLowerCase() ?? '',
  ].join('|')

/**
 * Returns the tax rates, each checked at start-up: a country code, a region
 * that is a code of its country (a name would never match an address), a
 * percent from 0 to 100, and one rate at most for each country, region and
 * tax class. Throws on anything else, since a wrong rate would tax every
 * order to that place wrongly.
 */
const resolveTaxRates = (rates: StoreTaxRate[] | undefined): StoreTaxRate[] => {
  const seen = new Map<string, number>()
  return (rates ?? []).map((rate, index) => {
    const row = `taxRates[${index}]`
    if (!(COUNTRY_CODES as readonly string[]).includes(rate.country)) {
      throw new Error(
        `store: ${row}.country must be a two-letter country code such as US, not ${shown(rate.country)}.`,
      )
    }
    const region = rate.region?.trim()
    if (
      region &&
      getSubdivisionKey(rate.country, region)?.toUpperCase() !==
        region.toUpperCase()
    ) {
      throw new Error(
        `store: ${row}.region must be the code of a state or province of ${rate.country}, not ${shown(rate.region)}.`,
      )
    }
    if (!isPercent(rate.percent)) {
      throw new Error(
        `store: ${row}.percent must be a number from 0 to 100, not ${shown(rate.percent)}.`,
      )
    }
    const key = rateKey(rate)
    const earlier = seen.get(key)
    if (earlier !== undefined) {
      throw new Error(
        `store: ${row} is a second rate for taxRates[${earlier}]’s country, region and tax class; keep one.`,
      )
    }
    seen.set(key, index)
    return { ...rate }
  })
}

/**
 * Returns the volume tiers, each checked at start-up: a threshold above 0
 * and above the tier before it, and a percent from 0 to 100. Throws on
 * anything else.
 */
const resolveVolumeTiers = (
  tiers: StoreVolumeTier[] | undefined,
): StoreVolumeTier[] =>
  (tiers ?? []).map((tier, index, all) => {
    const row = `volumeTiers[${index}]`
    if (!(typeof tier.threshold === 'number' && tier.threshold > 0)) {
      throw new Error(
        `store: ${row}.threshold must be a number above 0, not ${shown(tier.threshold)}.`,
      )
    }
    const before = all[index - 1]
    if (before && !(tier.threshold > before.threshold)) {
      throw new Error(
        `store: ${row}.threshold must be above volumeTiers[${index - 1}].threshold, ${before.threshold}, not ${tier.threshold}.`,
      )
    }
    if (!isPercent(tier.percent)) {
      throw new Error(
        `store: ${row}.percent must be a number from 0 to 100, not ${shown(tier.percent)}.`,
      )
    }
    return { ...tier }
  })

/** Returns whether `value` is a whole number of at least 0. */
const isWholeAmount = (value: unknown): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

/**
 * Returns the shipping rates, each checked at start-up: a label not empty in
 * the default locale, country codes, no country in two rates and one rate at
 * most for everywhere else (pricing would use only the first), at least one
 * band, each `upTo` at least 1 and above the one before, and whole amounts of
 * at least 0. Throws on anything else.
 */
const resolveShippingRates = (
  rates: StoreShippingRate[] | undefined,
  defaultLocale: string,
): StoreShippingRate[] => {
  const ratedIn = new Map<string, number>()
  let everywhereElse: number | undefined
  return (rates ?? []).map((rate, index) => {
    const row = `shippingRates[${index}]`
    const label =
      typeof rate.label === 'string' ? rate.label : rate.label[defaultLocale]
    if (!label?.trim()) {
      throw new Error(
        `store: ${row}.label must not be empty in the default locale, ${defaultLocale}.`,
      )
    }
    const countries = rate.countries ?? []
    countries.forEach((country, at) => {
      if (!(COUNTRY_CODES as readonly string[]).includes(country)) {
        throw new Error(
          `store: ${row}.countries[${at}] must be a two-letter country code such as US, not ${shown(country)}.`,
        )
      }
      const earlier = ratedIn.get(country)
      if (earlier !== undefined && earlier !== index) {
        throw new Error(
          `store: ${row}.countries[${at}], ${shown(country)}, is in shippingRates[${earlier}] already; a country is in one rate at most.`,
        )
      }
      ratedIn.set(country, index)
    })
    if (countries.length === 0) {
      if (everywhereElse !== undefined) {
        throw new Error(
          `store: ${row} names no countries, as shippingRates[${everywhereElse}] does; one rate at most covers everywhere else.`,
        )
      }
      everywhereElse = index
    }
    if (rate.freeAbove != null && !isWholeAmount(rate.freeAbove)) {
      throw new Error(
        `store: ${row}.freeAbove must be a whole number of at least 0, not ${shown(rate.freeAbove)}.`,
      )
    }
    if (!rate.bands?.length) {
      throw new Error(`store: ${row}.bands must hold at least one band.`)
    }
    rate.bands.forEach((band, at) => {
      const place = `${row}.bands[${at}]`
      if (!(typeof band.upTo === 'number' && band.upTo >= 1)) {
        throw new Error(
          `store: ${place}.upTo must be a number of at least 1, not ${shown(band.upTo)}.`,
        )
      }
      const before = rate.bands[at - 1]
      if (before && !(band.upTo > before.upTo)) {
        throw new Error(
          `store: ${place}.upTo must be above ${row}.bands[${at - 1}].upTo, ${before.upTo}, not ${band.upTo}.`,
        )
      }
      if (!isWholeAmount(band.amount)) {
        throw new Error(
          `store: ${place}.amount must be a whole number of at least 0, not ${shown(band.amount)}.`,
        )
      }
    })
    return {
      ...rate,
      ...(rate.countries ? { countries: [...rate.countries] } : {}),
      bands: rate.bands.map((band) => ({ ...band })),
    }
  })
}

/**
 * Returns the options as the plugin uses them, each with its default. A label
 * is checked in `defaultLocale`, the app's `localization.defaultLocale`.
 */
export const resolveStoreOptions = (
  options: StoreOptions,
  defaultLocale = 'en',
): ResolvedStoreOptions => ({
  access: options.access,
  captcha: { verify: options.captcha?.verify },
  // The plugin reads `country`, `places` and `seo` off the app's config.
  country: 'US',
  currency: resolveStoreCurrency(options.currency),
  currentTermsVersion:
    options.currentTermsVersion ?? (() => Promise.resolve(null)),
  disabled: options.disabled ?? false,
  notify: options.notify,
  overrides: options.overrides ?? {},
  payAtPickup: options.payAtPickup ?? false,
  pricesIncludeTax: options.pricesIncludeTax ?? false,
  places: true,
  retention: {
    abandonedCheckoutDays: options.retention?.abandonedCheckoutDays ?? 30,
    guestOrderLinkDays: options.retention?.guestOrderLinkDays ?? 90,
  },
  revalidate: options.revalidate,
  seo: true,
  shippingRates: resolveShippingRates(options.shippingRates, defaultLocale),
  slugMap: {
    media: options.slugMap?.media ?? 'media',
    users: options.slugMap?.users ?? 'users',
  },
  taxRates: resolveTaxRates(options.taxRates),
  volumeTiers: resolveVolumeTiers(options.volumeTiers),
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
export const getStoreOptions = storeOptionsStore.read

/** Returns the currency an order was taken in: its own, else the store's. */
export const getOrderCurrency = (
  order: { currency?: null | string },
  source: Parameters<typeof getStoreOptions>[0],
): string => order.currency ?? getStoreOptions(source).currency.code
