import { describe, expect, it } from 'vitest'

import { createCurrency } from '../src/lib/currency'

describe('createCurrency', () => {
  it('counts decimals as Stripe does, whatever the case', () => {
    expect(createCurrency('usd')).toMatchObject({ code: 'USD', decimals: 2 })
    expect(createCurrency('JPY').decimals).toBe(0)
    // Intl gives none; Stripe counts hundredths.
    expect(createCurrency('isk').decimals).toBe(2)
  })
})
