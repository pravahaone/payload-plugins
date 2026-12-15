import { describe, expect, it } from 'vitest'

import {
  chargeableAmount,
  getCurrencyOptions,
  validateWholeAmount,
} from '../src/fields/money'

const args = {
  req: { t: (key: string) => key },
  required: false,
} as never

const beside = (currency: string) =>
  ({
    req: { t: (key: string) => key },
    required: false,
    siblingData: { currency },
  }) as never

describe('an amount field', () => {
  it('takes a whole number of the smallest unit, and refuses a fraction', () => {
    expect(validateWholeAmount(2500, args)).toBe(true)
    expect(validateWholeAmount(null, args)).toBe(true)
    expect(validateWholeAmount(25.5, args)).toBe('payment:wholeAmount')
  })
})

describe('an amount Stripe charges', () => {
  it('is a whole number of krónur or shillings, as Stripe takes no fraction of them', () => {
    expect(chargeableAmount('isk')(249000, args)).toBe(true)
    expect(chargeableAmount('isk')(249050, args)).toBe('payment:wholeCharge')
    expect(chargeableAmount('UGX')(150001, args)).toBe('payment:wholeCharge')
    expect(chargeableAmount('usd')(249050, args)).toBe(true)
    expect(chargeableAmount('isk')(25.5, args)).toBe('payment:wholeAmount')
    expect(chargeableAmount('isk')(null, args)).toBe(true)
  })

  it('reads the currency beside the field when it has none of its own', () => {
    expect(chargeableAmount()(249050, beside('isk'))).toBe(
      'payment:wholeCharge',
    )
    expect(chargeableAmount()(249000, beside('isk'))).toBe(true)
    expect(chargeableAmount()(249050, beside('lbp'))).toBe(true)
    expect(chargeableAmount()(249050, args)).toBe(true)
  })
})

describe('a currency select', () => {
  it('offers lower-case ISO 4217 codes, labeled by the code', () => {
    expect(getCurrencyOptions()).toContainEqual({ label: 'USD', value: 'usd' })
    expect(getCurrencyOptions()).toContainEqual({ label: 'JPY', value: 'jpy' })
  })
})
