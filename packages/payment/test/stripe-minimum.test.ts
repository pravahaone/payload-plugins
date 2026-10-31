import { describe, expect, it } from 'vitest'

import { stripeMinimumOf } from '../src/lib'

describe('stripeMinimumOf', () => {
  it("is Stripe's least charge in the currency's smallest unit, and 0 where it lists none", () => {
    expect(stripeMinimumOf('usd')).toBe(50)
    expect(stripeMinimumOf('GBP')).toBe(30)
    expect(stripeMinimumOf('jpy')).toBe(50)
    expect(stripeMinimumOf('huf')).toBe(17_500)
    expect(stripeMinimumOf('dkk')).toBe(250)
    expect(stripeMinimumOf('kwd')).toBe(0)
  })
})
