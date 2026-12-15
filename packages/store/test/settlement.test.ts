import { describe, expect, it } from 'vitest'

import { getSettlementMismatch } from '../src/payments/confirm'

describe('getSettlementMismatch', () => {
  it('passes a payment for what the store opened it for', () => {
    expect(
      getSettlementMismatch(
        { amount: 3900, currency: 'usd' },
        { amount: 3900, currency: 'USD' },
      ),
    ).toBeNull()
  })

  it('names the amount or the currency that differs', () => {
    expect(
      getSettlementMismatch(
        { amount: 4000, currency: 'usd' },
        { amount: 3900, currency: 'USD' },
      ),
    ).toBe('amount')
    expect(
      getSettlementMismatch(
        { amount: 3900, currency: 'eur' },
        { amount: 3900, currency: 'USD' },
      ),
    ).toBe('currency')
    expect(
      getSettlementMismatch(
        { amount: 3900, currency: 'usd' },
        { amount: null },
      ),
    ).toBe('amount')
  })
})
