import { describe, expect, it } from 'vitest'

import { currencyFor } from '../src/lib/currency'

describe('currencyFor', () => {
  it('counts decimals as Stripe does, whatever the case', () => {
    expect(currencyFor('usd')).toMatchObject({ code: 'USD', decimals: 2 })
    expect(currencyFor('JPY').decimals).toBe(0)
    // Intl gives none; Stripe counts hundredths.
    expect(currencyFor('isk').decimals).toBe(2)
  })
})
