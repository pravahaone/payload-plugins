/** A cart item as {@link priceCart} reads it. */
export type QuoteItem = {
  /** The unit price, or undefined for an item whose price is unavailable. */
  unitPrice: number | undefined
  quantity: number
  /** The product's tax class; none is the standard rate. */
  taxClass?: null | string
  /** In the store's unit: the variant's if set, else the product's. */
  weight: number
}

/** A tier of the volume discount: the subtotal it starts at and the percent. */
export type VolumeTier = {
  threshold: number
  percent: number
}

/** A shipping rate: its countries (none: everywhere else) and weight bands. */
export type ShippingRate = {
  label: string
  countries: string[]
  /** Ascending by `upTo`: the cart's weight falls in the first band it fits. */
  bands: { upTo: number; amount: number }[]
  /** A discounted subtotal at or above this ships free. */
  freeAbove?: number | null
}

/**
 * One tax rate: a country, a region within it when the country needs one,
 * the tax class it is for (none: the standard rate), and the percentage.
 */
export type TaxRate = {
  country: string
  region?: null | string
  percent: number
  taxClass?: null | string
}

/** The store's pricing options, as {@link priceCart} reads them. */
export type StoreRules = {
  volumeTiers: VolumeTier[]
  shippingRates: ShippingRate[]
  taxRates: TaxRate[]
  /** Whether the prices hold the tax, which is then taken out, not added. */
  pricesIncludeTax?: boolean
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
 * A discount the quote applied. `label` is what the admin shows: the
 * coupon's code, or the volume tier in English; a page and a customer's
 * mail word a volume discount themselves from `percent`.
 */
type DiscountLine = {
  kind: 'coupon' | 'volume'
  label: string
  amount: number
  /** The volume tier's percentage, for the page to word. */
  percent?: number
}

/**
 * The shipping line of a quote. A rate's `label` is the app's, from the
 * plugin's options, in the language asked for; a pickup has none, and the
 * page words it.
 */
export type ShippingLine =
  | { available: true; label: string; amount: number; pickup?: true }
  | { available: false; reason: 'no-rate' | 'too-heavy' }

/**
 * A priced cart. Every amount is a whole number in the currency's smallest
 * unit, and every amount worked out a multiple of its charge step; the weight
 * is in the store's unit.
 */
export type Quote = {
  subtotal: number
  weight: number
  discounts: DiscountLine[]
  /** The subtotal less discounts; tax and free shipping are measured on it. */
  discounted: number
  /** The tax, its rate if all items share one, and whether prices hold it. */
  tax: { amount: number; included: boolean; rate: null | number }
  shipping: ShippingLine
  /** Undefined while an item has no price or the cart cannot ship. */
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

/**
 * Rounds a worked-out amount to the nearest one the currency is charged
 * in: one minor unit, or 100 of them for ISK and UGX (`getChargeStep`).
 */
const roundTo = (value: number, step: number) => Math.round(value / step) * step

/** Returns the tier a subtotal reaches (the highest at or below it), if any. */
export const getVolumeTier = (
  tiers: readonly VolumeTier[],
  subtotal: number,
): VolumeTier | undefined =>
  [...tiers]
    .filter((tier) => tier.percent > 0 && subtotal >= tier.threshold)
    .sort((a, b) => b.threshold - a.threshold)[0]

/** Returns a country's rate: its own, else the one that names no countries. */
export const findShippingRate = (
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

/** Returns the shipping for a weight under a rate, free from `freeAbove`. */
export const getShippingLine = (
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

/** Returns a tax class as it is matched; an empty one is the standard rate. */
const normalizeTaxClass = (taxClass: null | string | undefined): string =>
  taxClass?.trim().toLowerCase() ?? ''

/**
 * Returns the percentage a destination taxes a tax class at: of the class's
 * rates for the country, the one naming the region, else the one with no
 * region; a class with neither is taxed at the standard rate, found the same
 * way; an unmatched destination at nothing.
 */
export const getTaxRate = (
  rates: readonly TaxRate[],
  destination: { country?: string; region?: string },
  taxClass?: null | string,
): number => {
  const country = destination.country?.toUpperCase()
  if (!country) return 0
  const region = destination.region?.trim().toUpperCase()
  const ofClass = (kind: string) => {
    const matching = rates.filter(
      (rate) =>
        rate.country.toUpperCase() === country &&
        normalizeTaxClass(rate.taxClass) === kind,
    )
    const exact = region
      ? matching.find((rate) => rate.region?.trim().toUpperCase() === region)
      : undefined
    return (exact ?? matching.find((rate) => !rate.region?.trim()))?.percent
  }
  const kind = normalizeTaxClass(taxClass)
  return (kind ? ofClass(kind) : undefined) ?? ofClass('') ?? 0
}

/** Returns what a coupon takes off a remainder, never more than all of it. */
const couponAmount = (
  coupon: Coupon,
  remainder: number,
  step: number,
): number =>
  Math.min(
    coupon.kind === 'percent'
      ? roundTo((remainder * coupon.value) / 100, step)
      : coupon.value,
    remainder,
  )

/**
 * Prices a cart. The volume discount is taken first, on the subtotal; the
 * coupon from what remains; tax is each tax class's rate at the
 * destination on the class's share of the discounted goods, nothing where
 * the table names no rate, added to them or, where the prices include it,
 * taken out of them; shipping is the band the cart's weight falls in under
 * the destination's rate, nothing for a pickup; the total is what the card
 * is charged. An item without a price, or a cart no rate can carry, leaves
 * the total undefined rather than guessing.
 */
export const priceCart = ({
  chargeStep = 1,
  coupon,
  fulfillment,
  items,
  rules,
  taxRate,
}: {
  /**
   * The currency's charge step (`getChargeStep`); discounts and tax are
   * rounded to it.
   * @default 1
   */
  chargeStep?: number
  coupon?: Coupon | null
  fulfillment: Fulfillment
  items: readonly QuoteItem[]
  rules: StoreRules
  /** A percentage that replaces the table's rate for the destination. */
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
  const tier = getVolumeTier(rules.volumeTiers, subtotal)
  if (tier) {
    const amount = Math.min(
      roundTo((subtotal * tier.percent) / 100, chargeStep),
      remainder,
    )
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
    const amount = couponAmount(coupon, remainder, chargeStep)
    if (amount > 0) {
      discounts.push({ kind: 'coupon', label: coupon.code, amount })
      remainder -= amount
    }
  }
  const discounted = remainder

  // Each tax class's share of the goods, discounted in proportion, is taxed
  // at its rate.
  const shares = new Map<string, number>()
  for (const item of items) {
    const kind = normalizeTaxClass(item.taxClass)
    shares.set(
      kind,
      (shares.get(kind) ?? 0) + (item.unitPrice ?? 0) * item.quantity,
    )
  }
  if (shares.size === 0) shares.set('', 0)
  const included = Boolean(rules.pricesIncludeTax)
  const rates = new Set<number>()
  let taxed = 0
  for (const [kind, goods] of shares) {
    const rate = taxRate ?? getTaxRate(rules.taxRates ?? [], fulfillment, kind)
    rates.add(rate)
    const base = subtotal > 0 ? (goods * discounted) / subtotal : 0
    taxed += included ? base - base / (1 + rate / 100) : (base * rate) / 100
  }
  const tax = {
    amount: roundTo(taxed, chargeStep),
    included,
    rate: rates.size === 1 ? [...rates][0]! : null,
  }

  const shipping: ShippingLine =
    fulfillment.method === 'pickup'
      ? { available: true, label: '', amount: 0, pickup: true }
      : getShippingLine(
          findShippingRate(rules.shippingRates, fulfillment.country),
          weight,
          discounted,
        )

  const total =
    priced && shipping.available
      ? discounted + (included ? 0 : tax.amount) + shipping.amount
      : undefined

  return { subtotal, weight, discounts, discounted, tax, shipping, total }
}
