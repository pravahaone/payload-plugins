/*
 * The order's arithmetic, as pure functions the server runs to price a
 * checkout and the tests run without one: subtotal, the volume discount
 * and the coupon, tax by destination, shipping by country and weight, and
 * the total. Every amount is a whole number in the currency's smallest
 * unit; every weight is in the store's one unit, whichever it is.
 */

export type QuoteItem = {
  /** The unit price, or nothing for an item whose price is unavailable. */
  unitPrice: number | undefined
  quantity: number
  /** In the store's unit; a variant's when it has one, else the product's. */
  weight: number
}

/** A tier of the storewide volume discount: the subtotal it starts at and the percentage. */
export type VolumeTier = {
  threshold: number
  percent: number
}

/** One shipping rate: the countries it covers (none means everywhere else) and its weight bands. */
export type ShippingRate = {
  label: string
  countries: string[]
  /** Ascending by `upTo`: the cart's weight falls in the first band it fits. */
  bands: { upTo: number; amount: number }[]
  /** A discounted subtotal at or above this ships free. */
  freeAbove?: number | null
}

/** One tax rate: a country, a region within it when the country needs one, and the percentage. */
export type TaxRate = {
  country: string
  region?: null | string
  percent: number
}

export type StoreRules = {
  volumeTiers: VolumeTier[]
  shippingRates: ShippingRate[]
  taxRates: TaxRate[]
}

export type Coupon = {
  code: string
  kind: 'fixed' | 'percent'
  value: number
}

/**
 * How the order reaches the customer, with the destination the tax table
 * is matched on: the pickup location's country and region, or the
 * shipping address's. A pickup without a location known yet is taxed at
 * nothing, as an unmatched destination is.
 */
export type Fulfillment =
  | { method: 'pickup'; country?: string; region?: string }
  | { method: 'ship'; country: string; region?: string }

/**
 * A discount the quote applied. `label` is what the admin and the mail
 * show: the coupon's code, or the volume tier as the default language
 * writes it; a page words a volume discount itself from `percent`.
 */
type DiscountLine = {
  kind: 'coupon' | 'volume'
  label: string
  amount: number
  /** The volume tier's percentage, for the page to word. */
  percent?: number
}

/**
 * How the order travels. A rate's `label` is the editor's, in the language
 * asked for; a pickup has none, and the page words it.
 */
export type ShippingLine =
  | { available: true; label: string; amount: number; pickup?: true }
  | { available: false; reason: 'no-rate' | 'too-heavy' }

export type Quote = {
  subtotal: number
  weight: number
  discounts: DiscountLine[]
  /** The subtotal less the discounts: what tax and free shipping are measured on. */
  discounted: number
  tax: { rate: number; amount: number }
  shipping: ShippingLine
  /** Undefined while the order cannot be completed: a line is missing a price, or it cannot ship. */
  total: number | undefined
}

/** Why a coupon code cannot be applied now, for this customer. */
export type CouponRefusal =
  | 'expired'
  | 'inactive'
  | 'not-yet-valid'
  | 'someone-elses'
  | 'unknown'
  | 'used-up'

const round = (value: number) => Math.round(value)

/** The tier a subtotal reaches, the highest threshold at or below it, or nothing. */
export const volumeTierFor = (
  tiers: readonly VolumeTier[],
  subtotal: number,
): VolumeTier | undefined =>
  [...tiers]
    .filter((tier) => tier.percent > 0 && subtotal >= tier.threshold)
    .sort((a, b) => b.threshold - a.threshold)[0]

/** The rate covering a country: its own, else the one that names no countries. */
export const shippingRateFor = (
  rates: readonly ShippingRate[],
  country: string,
): ShippingRate | undefined => {
  const code = country.toUpperCase()
  return (
    rates.find((rate) =>
      rate.countries.some((c) => c.toUpperCase() === code),
    ) ?? rates.find((rate) => rate.countries.length === 0)
  )
}

/** The shipping line for a weight under a rate, free at or above the rate's threshold. */
export const shippingFor = (
  rate: ShippingRate | undefined,
  weight: number,
  discounted: number,
): ShippingLine => {
  if (!rate) return { available: false, reason: 'no-rate' }
  const band = [...rate.bands]
    .sort((a, b) => a.upTo - b.upTo)
    .find((candidate) => weight <= candidate.upTo)
  if (!band) return { available: false, reason: 'too-heavy' }
  const free = rate.freeAbove != null && discounted >= rate.freeAbove
  return { available: true, label: rate.label, amount: free ? 0 : band.amount }
}

/**
 * The percentage a destination is taxed at: the rate naming its country
 * and region, else the country's own rate with no region, else nothing.
 */
export const taxRateFor = (
  rates: readonly TaxRate[],
  destination: { country?: string; region?: string },
): number => {
  const country = destination.country?.toUpperCase()
  if (!country) return 0
  const region = destination.region?.trim().toUpperCase()
  const matching = rates.filter(
    (rate) => rate.country.toUpperCase() === country,
  )
  const exact = region
    ? matching.find((rate) => rate.region?.trim().toUpperCase() === region)
    : undefined
  const whole = matching.find((rate) => !rate.region?.trim())
  return (exact ?? whole)?.percent ?? 0
}

/** What a coupon takes off a remainder: its percentage or its amount, never more than the remainder. */
const couponAmount = (coupon: Coupon, remainder: number): number =>
  Math.min(
    coupon.kind === 'percent'
      ? round((remainder * coupon.value) / 100)
      : coupon.value,
    remainder,
  )

/**
 * Prices a cart. The volume discount is taken first, on the subtotal; the
 * coupon from what remains; tax is the destination's rate on the
 * discounted goods, nothing where the table names no rate; shipping is the
 * band the cart's weight falls in under the destination's rate, nothing
 * for a pickup; the total is what the card is charged. An item without a
 * price, or a cart no rate can carry, leaves the total undefined rather
 * than guessing.
 */
export const quote = ({
  coupon,
  fulfillment,
  items,
  rules,
  taxRate = taxRateFor(rules.taxRates ?? [], fulfillment),
}: {
  coupon?: Coupon | null
  fulfillment: Fulfillment
  items: readonly QuoteItem[]
  rules: StoreRules
  /** A percentage of the discounted goods, in place of the table's rate for the destination. */
  taxRate?: number
}): Quote => {
  const priced = items.every((item) => typeof item.unitPrice === 'number')
  const subtotal = items.reduce(
    (sum, item) => sum + (item.unitPrice ?? 0) * item.quantity,
    0,
  )
  const weight = items.reduce(
    (sum, item) => sum + item.weight * item.quantity,
    0,
  )

  const discounts: DiscountLine[] = []
  let remainder = subtotal
  const tier = volumeTierFor(rules.volumeTiers, subtotal)
  if (tier) {
    const amount = Math.min(round((subtotal * tier.percent) / 100), remainder)
    if (amount > 0) {
      discounts.push({
        kind: 'volume',
        label: `${tier.percent}% off`,
        amount,
        percent: tier.percent,
      })
      remainder -= amount
    }
  }
  if (coupon) {
    const amount = couponAmount(coupon, remainder)
    if (amount > 0) {
      discounts.push({ kind: 'coupon', label: coupon.code, amount })
      remainder -= amount
    }
  }
  const discounted = remainder

  const tax = { rate: taxRate, amount: round((discounted * taxRate) / 100) }

  const shipping: ShippingLine =
    fulfillment.method === 'pickup'
      ? { available: true, label: '', amount: 0, pickup: true }
      : shippingFor(
          shippingRateFor(rules.shippingRates, fulfillment.country),
          weight,
          discounted,
        )

  const total =
    priced && shipping.available
      ? discounted + tax.amount + shipping.amount
      : undefined

  return { subtotal, weight, discounts, discounted, tax, shipping, total }
}
