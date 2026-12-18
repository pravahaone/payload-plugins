import type { Payload, PayloadRequest } from 'payload'

import { getChargeStep } from '@pravahaone/payload-payment/lib'
import { getId, getLocalizedLabel, getSiteTimezone } from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'
import { getDayInZone } from '@pravahaone/shared/zones'

import { getPrice } from '../lib/price'
import {
  priceCart,
  type Coupon,
  type CouponRefusal,
  type Fulfillment,
  type Quote,
  type QuoteItem,
  type StoreRules,
} from '../lib/pricing'
import { getStoreOptions, type ResolvedStoreOptions } from '../options'
import { CARTS_SLUG, COUPONS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Cart, Coupon as CouponDocument } from '../types'

/**
 * Returns the store's rules as the pricing functions read them, from the
 * plugin's options, with a shipping rate's label in `locale`, else in the
 * app's default locale.
 */
const resolveStoreRules = (
  options: Pick<
    ResolvedStoreOptions,
    'pricesIncludeTax' | 'shippingRates' | 'taxRates' | 'volumeTiers'
  >,
  locale: null | string | undefined,
  defaultLocale: string,
): StoreRules => ({
  volumeTiers: options.volumeTiers.map((tier) => ({ ...tier })),
  shippingRates: options.shippingRates.map((rate) => ({
    label: getLocalizedLabel(rate.label, locale, defaultLocale),
    countries: rate.countries ?? [],
    bands: rate.bands.map((band) => ({ ...band })),
    freeAbove: rate.freeAbove,
  })),
  taxRates: options.taxRates.map((rate) => ({ ...rate })),
  pricesIncludeTax: options.pricesIncludeTax,
})

/**
 * Returns the store's rules from the plugin's options, with a shipping rate's
 * label in the language asked for, else the request's, else the app's
 * default.
 */
export const getStoreRules = (
  payload: Payload,
  req?: PayloadRequest,
  locale?: null | string,
): StoreRules =>
  resolveStoreRules(
    getStoreOptions(payload),
    locale ?? req?.locale,
    getDefaultLocale(payload),
  )

const published = (doc: null | { _status?: null | string }) =>
  doc?._status === 'published'

/**
 * Returns the items of a cart as pricing reads them: each line's unit price
 * in the store's currency and its weight, a variant's own when it has one.
 * The cart is read at depth one, so a line's product and variant are
 * documents. A product or variant not published has no price, so it cannot
 * be paid for; nor has a variant of another product, or a product sold by
 * variant named without one.
 */
const buildQuoteItems = (cart: Cart, currencyCode: string): QuoteItem[] =>
  (cart.items ?? []).map((item) => {
    const product = typeof item.product === 'object' ? item.product : null
    const variant = typeof item.variant === 'object' ? item.variant : null
    const sold =
      published(product) &&
      (variant
        ? published(variant) &&
          String(getId(variant.product)) === String(product?.id)
        : !product?.enableVariants)
    return {
      quantity: item.quantity,
      // A variant is taxed as its product is.
      taxClass: product?.taxClass,
      unitPrice: !sold
        ? undefined
        : variant
          ? getPrice(variant, currencyCode)
          : getPrice(product, currencyCode),
      weight: variant?.weight ?? product?.weight ?? 0,
    }
  })

/** How long a checkout holds a limited coupon's use after its last change. */
export const COUPON_HOLD_MS = 60 * 60 * 1000

/**
 * Returns the uses of a limited coupon held by checkouts still open: pending
 * transactions carrying it, with no order yet, changed within
 * `COUPON_HOLD_MS`, other than `exceptCart`'s. A cart holds one use however
 * many payments it started, as a switch from card to pickup starts a second.
 * A checkout left longer gives its use back; one paid after still counts when
 * its order is recorded.
 */
export const countHeldCouponUses = async ({
  couponId,
  exceptCart,
  payload,
  req,
}: {
  couponId: number | string
  exceptCart?: string
  payload: Payload
  req?: PayloadRequest
}): Promise<number> => {
  const { docs } = await payload.find({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { cart: true },
    where: {
      and: [
        { status: { equals: 'pending' } },
        // An order's transaction counts in `redemptions` instead.
        { order: { exists: false } },
        { 'lines.discounts.coupon': { equals: couponId } },
        {
          updatedAt: {
            greater_than: new Date(Date.now() - COUPON_HOLD_MS).toISOString(),
          },
        },
        ...(exceptCart ? [{ cart: { not_equals: exceptCart } }] : []),
      ],
    },
  })
  const carts = new Set<string>()
  let withoutCart = 0
  for (const { cart } of docs as { cart?: unknown }[]) {
    const id = getId(cart as never)
    if (id === undefined || id === null) withoutCart += 1
    else carts.add(String(id))
  }
  return carts.size + withoutCart
}

/**
 * Returns why a coupon cannot be applied now, for this customer (null: a
 * guest), or undefined when it can; `held` uses count as spent. Its dates are
 * days, from the start of the first to the end of the last in `timeZone`,
 * the app's: Payload keeps a picked day at 12:00 UTC.
 */
export const getCouponRefusal = (
  coupon: CouponDocument,
  customerId: null | string,
  now = new Date(),
  held = 0,
  timeZone = 'UTC',
): CouponRefusal | undefined => {
  if (!coupon.active) return 'inactive'
  const today = getDayInZone(now, timeZone)
  if (coupon.validFrom && getDayInZone(coupon.validFrom, 'UTC') > today)
    return 'not-yet-valid'
  if (coupon.validUntil && getDayInZone(coupon.validUntil, 'UTC') < today)
    return 'expired'
  if (
    typeof coupon.maxRedemptions === 'number' &&
    (coupon.redemptions ?? 0) + held >= coupon.maxRedemptions
  ) {
    return 'used-up'
  }
  const owner = getId(coupon.customer)
  if (owner && String(owner) !== customerId) return 'someone-elses'
  return undefined
}

const asCoupon = (coupon: CouponDocument): Coupon => ({
  code: coupon.code,
  kind: coupon.kind,
  value: coupon.value,
})

/**
 * Returns the coupon a checkout uses: the code the customer entered, when it
 * is valid for them, else the standing coupon that belongs to their account,
 * if one is. A code that cannot be applied is answered with the reason,
 * never silently dropped. A limited coupon's uses held by other carts'
 * checkouts count as spent. Read with `overrideAccess`: only staff read
 * coupons.
 */
export const resolveCoupon = async ({
  cartId,
  code,
  customerId,
  payload,
  req,
}: {
  /** The cart checking out, whose own hold leaves the use to it. */
  cartId?: string
  code?: null | string
  customerId: null | string
  payload: Payload
  req?: PayloadRequest
}): Promise<
  | { coupon: CouponDocument; refusal?: undefined }
  | { coupon?: undefined; refusal?: CouponRefusal }
> => {
  const entered = code?.trim().toUpperCase()
  if (entered) {
    const coupon = (await payload.findOne({
      collection: COUPONS_SLUG,
      depth: 0,
      req,
      where: { code: { equals: entered } },
      overrideAccess: true,
    })) as CouponDocument | null
    if (!coupon) return { refusal: 'unknown' }
    const refusal = getCouponRefusal(
      coupon,
      customerId,
      new Date(),
      await heldBesides(coupon, cartId, payload, req),
      getSiteTimezone(payload),
    )
    return refusal ? { refusal } : { coupon }
  }

  // A guest has no standing coupon.
  if (!customerId) return {}
  // Every one is read: a used-up or lapsed coupon is only known after the
  // read, and a cap would hide an older one that still applies.
  const own = await payload.find({
    collection: COUPONS_SLUG,
    depth: 0,
    limit: 0,
    pagination: false,
    req,
    sort: '-createdAt',
    where: {
      and: [{ customer: { equals: customerId } }, { active: { equals: true } }],
    },
    overrideAccess: true,
  })
  for (const coupon of own.docs as CouponDocument[]) {
    const held = await heldBesides(coupon, cartId, payload, req)
    if (
      !getCouponRefusal(
        coupon,
        customerId,
        new Date(),
        held,
        getSiteTimezone(payload),
      )
    ) {
      return { coupon }
    }
  }
  return {}
}

/** Returns the uses other carts hold, counted only for a limited coupon. */
const heldBesides = (
  coupon: CouponDocument,
  cartId: string | undefined,
  payload: Payload,
  req: PayloadRequest | undefined,
): Promise<number> =>
  typeof coupon.maxRedemptions === 'number'
    ? countHeldCouponUses({
        couponId: coupon.id,
        exceptCart: cartId,
        payload,
        req,
      })
    : Promise.resolve(0)

export type CartQuote = {
  /** The cart as it was priced: what a payment records, so the two agree. */
  cart: Cart
  quote: Quote
  coupon?: CouponDocument
  couponRefusal?: CouponRefusal
}

/**
 * Prices a customer's cart for a fulfillment: the cart's lines at the
 * store's prices and weights, the coupon entered or owned, and the
 * shipping, the volume discount and the tax at the rates the plugin's
 * options name for the destination. One computation, run for the estimate
 * the checkout shows and again when the payment is initiated, so the two
 * cannot disagree.
 */
export const quoteCart = async ({
  cartId,
  couponCode,
  currencyCode,
  customerId,
  fulfillment,
  locale,
  payload,
  req,
}: {
  cartId: string
  couponCode?: null | string
  currencyCode: string
  /** The cart's account, or null for a guest's. */
  customerId: null | string
  fulfillment: Fulfillment
  /** The language the customer reads the rate in; the default where none. */
  locale?: null | string
  payload: Payload
  req?: PayloadRequest
}): Promise<CartQuote> => {
  const cart = (await payload.findByID({
    collection: CARTS_SLUG,
    depth: 1,
    id: cartId,
    req,
    overrideAccess: true,
  })) as Cart
  const rules = getStoreRules(payload, req, locale)
  const resolved = await resolveCoupon({
    cartId,
    code: couponCode,
    customerId,
    payload,
    req,
  })
  const result = priceCart({
    chargeStep: getChargeStep(currencyCode),
    coupon: resolved.coupon ? asCoupon(resolved.coupon) : null,
    fulfillment,
    items: buildQuoteItems(cart, currencyCode),
    rules,
  })
  return {
    cart,
    quote: result,
    coupon: resolved.coupon,
    couponRefusal: resolved.refusal,
  }
}
