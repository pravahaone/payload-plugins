import { describe, expect, it } from 'vitest'

import {
  getArrivingAmount,
  getCoveredFee,
  DEFAULT_PROCESSING_FEE_RATES,
} from '../src/lib/processing-fee'

const nonprofit = { fixed: 30, percent: 2.2, recurringPercent: 0.7 }

describe('getCoveredFee', () => {
  it('grosses the charge up so the whole donation arrives, and no more', () => {
    const fee = getCoveredFee(5000, nonprofit, 'one-time')
    expect(fee).toBe(144)
    expect(
      getArrivingAmount(5000 + fee, nonprofit, 'one-time'),
    ).toBeGreaterThanOrEqual(5000)
    expect(
      getArrivingAmount(5000 + fee - 1, nonprofit, 'one-time'),
    ).toBeLessThan(5000)
  })

  it('adds the billing percentage to a monthly donation', () => {
    const once = getCoveredFee(10000, nonprofit, 'one-time')
    const monthly = getCoveredFee(10000, nonprofit, 'monthly')
    expect(monthly).toBeGreaterThan(once)
    expect(
      getArrivingAmount(10000 + monthly, nonprofit, 'monthly'),
    ).toBeGreaterThanOrEqual(10000)
  })

  it('holds for every donation from a dollar up', () => {
    for (let donation = 100; donation <= 100000; donation += 97) {
      for (const frequency of ['one-time', 'monthly'] as const) {
        const fee = getCoveredFee(
          donation,
          DEFAULT_PROCESSING_FEE_RATES,
          frequency,
        )
        expect(
          getArrivingAmount(
            donation + fee,
            DEFAULT_PROCESSING_FEE_RATES,
            frequency,
          ),
        ).toBeGreaterThanOrEqual(donation)
        expect(
          getArrivingAmount(
            donation + fee - 1,
            DEFAULT_PROCESSING_FEE_RATES,
            frequency,
          ),
        ).toBeLessThan(donation)
      }
    }
  })

  it('adds nothing for rates that make no sense', () => {
    expect(
      getCoveredFee(5000, { ...nonprofit, percent: 100 }, 'one-time'),
    ).toBe(0)
    expect(getCoveredFee(0, nonprofit, 'one-time')).toBe(0)
  })
})
