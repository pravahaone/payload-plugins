import { describe, expect, it } from 'vitest'

import {
  priceCart,
  getShippingLine,
  findShippingRate,
  getTaxRate,
  getVolumeTier,
  type StoreRules,
} from '../src/lib/pricing'

// The order's arithmetic: the volume discount first, the coupon on the
// remainder, tax on the discounted goods, shipping by the destination's rate
// and the cart's weight, and a total that is undefined rather than guessed.

const rules: StoreRules = {
  volumeTiers: [
    { threshold: 5000, percent: 5 },
    { threshold: 10000, percent: 10 },
  ],
  shippingRates: [
    {
      label: 'Domestic',
      countries: ['US'],
      bands: [
        { upTo: 500, amount: 500 },
        { upTo: 2000, amount: 900 },
      ],
      freeAbove: 7500,
    },
    {
      label: 'International',
      countries: [],
      bands: [{ upTo: 2000, amount: 2500 }],
    },
  ],
  taxRates: [],
}

const taxRates = [
  { country: 'US', percent: 5 },
  { country: 'US', region: 'IL', percent: 10 },
  { country: 'CA', region: 'QC', percent: 15 },
]
const taxed: StoreRules = { ...rules, taxRates }

const book = { unitPrice: 2000, quantity: 1, weight: 400 }

describe('getVolumeTier', () => {
  it('picks the highest tier the subtotal reaches, or none', () => {
    expect(getVolumeTier(rules.volumeTiers, 4999)).toBeUndefined()
    expect(getVolumeTier(rules.volumeTiers, 5000)?.percent).toBe(5)
    expect(getVolumeTier(rules.volumeTiers, 12000)?.percent).toBe(10)
  })
})

describe('findShippingRate', () => {
  it('matches a named country, case-insensitively, else the rate for everywhere else', () => {
    expect(findShippingRate(rules.shippingRates, 'us')?.label).toBe('Domestic')
    expect(findShippingRate(rules.shippingRates, 'IN')?.label).toBe(
      'International',
    )
    expect(findShippingRate([rules.shippingRates[0]!], 'IN')).toBeUndefined()
  })
})

describe('getTaxRate', () => {
  it('prefers the region, falls back to the country, and taxes an unmatched destination at nothing', () => {
    expect(getTaxRate(taxRates, { country: 'US', region: 'IL' })).toBe(10)
    expect(getTaxRate(taxRates, { country: 'us', region: 'il' })).toBe(10)
    expect(getTaxRate(taxRates, { country: 'US', region: 'NY' })).toBe(5)
    expect(getTaxRate(taxRates, { country: 'US' })).toBe(5)
    expect(getTaxRate(taxRates, { country: 'CA', region: 'ON' })).toBe(0)
    expect(getTaxRate(taxRates, { country: 'FR' })).toBe(0)
    expect(getTaxRate(taxRates, {})).toBe(0)
  })

  it("takes a tax class's own rate where the table has one, else the standard rate", () => {
    const classed = [
      { country: 'GB', percent: 20 },
      { country: 'GB', percent: 5, taxClass: 'reduced' },
      { country: 'GB', percent: 0, taxClass: 'zero' },
    ]
    expect(getTaxRate(classed, { country: 'GB' }, 'reduced')).toBe(5)
    expect(getTaxRate(classed, { country: 'GB' }, ' Zero ')).toBe(0)
    expect(getTaxRate(classed, { country: 'GB' }, 'luxury')).toBe(20)
    expect(getTaxRate(classed, { country: 'GB' })).toBe(20)
    expect(
      getTaxRate(taxRates, { country: 'US', region: 'IL' }, 'reduced'),
    ).toBe(10)
  })
})

describe('getShippingLine', () => {
  it('takes the first band the weight fits, free above the threshold, unavailable beyond the last', () => {
    const rate = rules.shippingRates[0]!
    expect(getShippingLine(rate, 400, 1000)).toEqual({
      available: true,
      label: 'Domestic',
      amount: 500,
    })
    expect(getShippingLine(rate, 501, 1000)).toMatchObject({ amount: 900 })
    expect(getShippingLine(rate, 400, 7500)).toMatchObject({ amount: 0 })
    expect(getShippingLine(rate, 2001, 1000)).toEqual({
      available: false,
      reason: 'too-heavy',
    })
    expect(getShippingLine(undefined, 1, 1)).toEqual({
      available: false,
      reason: 'no-rate',
    })
  })
})

describe('quote', () => {
  it('sums a plain cart with shipping and no discount', () => {
    const result = priceCart({
      fulfillment: { method: 'ship', country: 'US' },
      items: [book, { ...book, quantity: 2 }],
      rules,
    })
    expect(result.subtotal).toBe(6000)
    expect(result.weight).toBe(1200)
    expect(result.discounts).toEqual([
      { kind: 'volume', label: '5% off', amount: 300, percent: 5 },
    ])
    expect(result.discounted).toBe(5700)
    expect(result.shipping).toMatchObject({ label: 'Domestic', amount: 900 })
    expect(result.tax).toEqual({ amount: 0, included: false, rate: 0 })
    expect(result.total).toBe(6600)
  })

  it('takes the coupon from what the volume discount leaves, and caps a fixed one', () => {
    const percent = priceCart({
      coupon: { code: 'HALF', kind: 'percent', value: 50 },
      fulfillment: { method: 'pickup' },
      items: [{ ...book, quantity: 5 }],
      rules,
    })
    expect(percent.discounts).toEqual([
      { kind: 'volume', label: '10% off', amount: 1000, percent: 10 },
      { kind: 'coupon', label: 'HALF', amount: 4500 },
    ])
    expect(percent.total).toBe(4500)
    // A pickup has no label of the server's; the page words it.
    expect(percent.shipping).toEqual({
      available: true,
      amount: 0,
      label: '',
      pickup: true,
    })

    const fixed = priceCart({
      coupon: { code: 'BIG', kind: 'fixed', value: 99999 },
      fulfillment: { method: 'pickup' },
      items: [book],
      rules,
    })
    expect(fixed.discounts).toEqual([
      { kind: 'coupon', label: 'BIG', amount: 2000 },
    ])
    expect(fixed.total).toBe(0)

    // A percentage over the whole takes the whole, and tax none.
    const over = priceCart({
      coupon: { code: 'OVER', kind: 'percent', value: 150 },
      fulfillment: { method: 'pickup' },
      items: [book],
      rules,
      taxRate: 10,
    })
    expect(over.discounts).toEqual([
      { kind: 'coupon', label: 'OVER', amount: 2000 },
    ])
    expect(over.tax.amount).toBe(0)
    expect(over.total).toBe(0)
  })

  it('applies a tax rate to the discounted goods, not to shipping', () => {
    const result = priceCart({
      fulfillment: { method: 'ship', country: 'US' },
      items: [book],
      rules,
      taxRate: 10,
    })
    expect(result.tax).toEqual({ amount: 200, included: false, rate: 10 })
    expect(result.total).toBe(2000 + 200 + 500)
  })

  it("taxes by the destination's table rate: the region's, the country's, or nothing", () => {
    const shipped = priceCart({
      fulfillment: { method: 'ship', country: 'US', region: 'IL' },
      items: [book],
      rules: taxed,
    })
    expect(shipped.tax).toEqual({ amount: 200, included: false, rate: 10 })
    const collected = priceCart({
      fulfillment: { method: 'pickup', country: 'US', region: 'NY' },
      items: [book],
      rules: taxed,
    })
    expect(collected.tax).toEqual({ amount: 100, included: false, rate: 5 })
    expect(collected.total).toBe(2100)
    const unknown = priceCart({
      fulfillment: { method: 'pickup' },
      items: [book],
      rules: taxed,
    })
    expect(unknown.tax).toEqual({ amount: 0, included: false, rate: 0 })
  })

  it('taxes each tax class at its own rate, on its share of the discounted goods', () => {
    const classed: StoreRules = {
      ...rules,
      taxRates: [
        { country: 'GB', percent: 20 },
        { country: 'GB', percent: 5, taxClass: 'reduced' },
      ],
      volumeTiers: [{ threshold: 2000, percent: 10 }],
    }
    const result = priceCart({
      fulfillment: { method: 'pickup', country: 'GB' },
      items: [book, { ...book, taxClass: 'Reduced' }],
      rules: classed,
    })
    // 4000 less 10% is 3600: half at 20%, half at 5%.
    expect(result.tax).toEqual({ amount: 450, included: false, rate: null })
    expect(result.total).toBe(3600 + 450)
  })

  it('takes the tax out of prices that include it, and adds nothing to the total', () => {
    const inclusive: StoreRules = {
      ...rules,
      pricesIncludeTax: true,
      taxRates: [{ country: 'GB', percent: 20 }],
    }
    const result = priceCart({
      fulfillment: { method: 'pickup', country: 'GB' },
      items: [{ ...book, unitPrice: 1200 }],
      rules: inclusive,
    })
    expect(result.tax).toEqual({ amount: 200, included: true, rate: 20 })
    expect(result.total).toBe(1200)
  })

  it('rounds an ISK discount and tax to whole krónur', () => {
    // Stripe counts ISK in hundredths but refuses any that are not 00.
    const result = priceCart({
      chargeStep: 100,
      coupon: { code: 'SALE', kind: 'percent', value: 15 },
      fulfillment: { method: 'ship', country: 'IS' },
      items: [{ unitPrice: 249000, quantity: 1, weight: 0 }],
      rules: {
        volumeTiers: [{ threshold: 100000, percent: 3 }],
        shippingRates: [
          {
            label: 'Iceland',
            countries: ['IS'],
            bands: [{ upTo: 1, amount: 99000 }],
          },
        ],
        taxRates: [{ country: 'IS', percent: 11 }],
      },
    })
    expect(result.discounts.map((line) => line.amount)).toEqual([7500, 36200])
    expect(result.tax.amount).toBe(22600)
    expect(result.total).toBe(205300 + 22600 + 99000)
    for (const amount of [result.discounted, result.tax.amount, result.total]) {
      expect((amount ?? 1) % 100).toBe(0)
    }
  })

  it('ships free above the rate threshold, measured after discounts', () => {
    const result = priceCart({
      fulfillment: { method: 'ship', country: 'US' },
      items: [{ ...book, quantity: 4 }],
      rules,
    })
    expect(result.discounted).toBe(7600)
    expect(result.shipping).toMatchObject({ amount: 0 })
  })

  it('leaves the total undefined when a line has no price or the cart cannot ship', () => {
    const unpriced = priceCart({
      fulfillment: { method: 'pickup' },
      items: [{ ...book, unitPrice: undefined }],
      rules,
    })
    expect(unpriced.total).toBeUndefined()

    const heavy = priceCart({
      fulfillment: { method: 'ship', country: 'FR' },
      items: [{ ...book, weight: 3000 }],
      rules,
    })
    expect(heavy.shipping).toEqual({ available: false, reason: 'too-heavy' })
    expect(heavy.total).toBeUndefined()
  })
})
