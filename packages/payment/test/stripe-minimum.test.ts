import { describe, expect, it } from 'vitest'

import { getStripeMinimum } from '../src/lib'

describe('getStripeMinimum', () => {
  it("is Stripe's least charge in the currency's smallest unit, and 0 where it lists none", () => {
    expect(getStripeMinimum('usd')).toBe(50)
    expect(getStripeMinimum('GBP')).toBe(30)
    expect(getStripeMinimum('jpy')).toBe(50)
    expect(getStripeMinimum('huf')).toBe(17_500)
    expect(getStripeMinimum('dkk')).toBe(250)
    expect(getStripeMinimum('kwd')).toBe(0)
  })
})
