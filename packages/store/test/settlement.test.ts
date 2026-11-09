import { describe, expect, it } from 'vitest'

import { settlementMismatch } from '../src/payments/confirm'

describe('settlementMismatch', () => {
  it('passes a payment for what the store opened it for', () => {
    expect(
      settlementMismatch(
        { amount: 3900, currency: 'usd' },
        { amount: 3900, currency: 'USD' },
      ),
    ).toBeNull()
  })

  it('names the amount or the currency that differs', () => {
    expect(
      settlementMismatch(
        { amount: 4000, currency: 'usd' },
        { amount: 3900, currency: 'USD' },
      ),
    ).toBe('amount')
    expect(
      settlementMismatch(
        { amount: 3900, currency: 'eur' },
        { amount: 3900, currency: 'USD' },
      ),
    ).toBe('currency')
    expect(
      settlementMismatch({ amount: 3900, currency: 'usd' }, { amount: null }),
    ).toBe('amount')
  })
})
