import { describe, expect, it } from 'vitest'

import {
  arrivesOf,
  coveredFeeOf,
  DEFAULT_PROCESSING_FEE_RATES,
} from '../src/lib/processing-fee'

const nonprofit = { fixed: 30, percent: 2.2, recurringPercent: 0.7 }

describe('coveredFeeOf', () => {
  it('grosses the charge up so the whole gift arrives, and no more', () => {
    const fee = coveredFeeOf(5000, nonprofit, 'one-time')
    expect(fee).toBe(144)
    expect(arrivesOf(5000 + fee, nonprofit, 'one-time')).toBeGreaterThanOrEqual(
      5000,
    )
    expect(arrivesOf(5000 + fee - 1, nonprofit, 'one-time')).toBeLessThan(5000)
  })

  it('adds the billing percentage to a monthly gift', () => {
    const once = coveredFeeOf(10000, nonprofit, 'one-time')
    const monthly = coveredFeeOf(10000, nonprofit, 'monthly')
    expect(monthly).toBeGreaterThan(once)
    expect(
      arrivesOf(10000 + monthly, nonprofit, 'monthly'),
    ).toBeGreaterThanOrEqual(10000)
  })

  it('holds for every gift from a dollar up', () => {
    for (let gift = 100; gift <= 100000; gift += 97) {
      for (const frequency of ['one-time', 'monthly'] as const) {
        const fee = coveredFeeOf(gift, DEFAULT_PROCESSING_FEE_RATES, frequency)
        expect(
          arrivesOf(gift + fee, DEFAULT_PROCESSING_FEE_RATES, frequency),
        ).toBeGreaterThanOrEqual(gift)
        expect(
          arrivesOf(gift + fee - 1, DEFAULT_PROCESSING_FEE_RATES, frequency),
        ).toBeLessThan(gift)
      }
    }
  })

  it('adds nothing for rates that make no sense', () => {
    expect(coveredFeeOf(5000, { ...nonprofit, percent: 100 }, 'one-time')).toBe(
      0,
    )
    expect(coveredFeeOf(0, nonprofit, 'one-time')).toBe(0)
  })
})
