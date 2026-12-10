import { describe, expect, it } from 'vitest'

import { CURRENCY_CODES } from '../src/lib/currencies'
import {
  chargeStepOf,
  formatAmount,
  minorOf,
  minorUnitsOf,
  typedOf,
} from '../src/lib/format-amount'

describe('formatAmount', () => {
  it('formats the smallest currency unit as money, in a locale', () => {
    expect(formatAmount(12345, 'usd', 'en')).toBe('$123.45')
    expect(formatAmount(500, 'eur', 'en')).toBe('€5.00')
    expect(formatAmount(500, 'eur', 'de-DE')).toMatch(/^5,00\s€$/)
  })

  it("divides by the currency's own minor units", () => {
    expect(formatAmount(2500, 'jpy', 'en')).toBe('¥2,500')
    expect(formatAmount(2500, 'usd', 'en')).toBe('$25.00')
  })

  it('keeps the cents of a Lebanese pound amount, which Stripe charges', () => {
    expect(formatAmount(150050, 'lbp', 'en')).toMatch(/^LBP\s1,500\.50$/)
    expect(formatAmount(135450, 'lbp', 'en')).toMatch(/^LBP\s1,354\.50$/)
  })

  it('shows as many digits as Stripe charges, in every currency', () => {
    // In English the fraction follows a point: "$0.01", "¥1", "KWD 0.001".
    const digitsOf = (code: string) =>
      /\.(\d+)/.exec(formatAmount(1, code, 'en'))?.[1]?.length ?? 0
    const charged = (code: string) =>
      Math.round(Math.log10(minorUnitsOf(code) / chargeStepOf(code)))
    expect(
      CURRENCY_CODES.filter((code) => digitsOf(code) !== charged(code)),
    ).toEqual([])
  })

  it('drops the fraction from a whole amount when asked, and only then', () => {
    expect(formatAmount(2500, 'usd', 'en-US', { trimWhole: true })).toBe('$25')
    expect(formatAmount(2550, 'usd', 'en-US', { trimWhole: true })).toBe(
      '$25.50',
    )
  })
})

describe('minorUnitsOf', () => {
  it('counts as Stripe does: hundredths, none for the yen, hundredths for the króna', () => {
    expect(minorUnitsOf('usd')).toBe(100)
    expect(minorUnitsOf('JPY')).toBe(1)
    expect(minorUnitsOf('kwd')).toBe(1000)
    expect(minorUnitsOf('isk')).toBe(100)
    expect(minorUnitsOf('ugx')).toBe(100)
    // Whatever the runtime's ICU says of them.
    for (const code of ['cop', 'huf', 'idr', 'pkr', 'rsd']) {
      expect(minorUnitsOf(code)).toBe(100)
    }
    // Stripe counts these in hundredths though the runtime gives them none.
    for (const code of ['all', 'lak', 'lbp', 'mmk', 'sos', 'yer']) {
      expect(minorUnitsOf(code), code).toBe(100)
    }
    for (const code of ['bif', 'clp', 'krw', 'vnd', 'xaf', 'xof']) {
      expect(minorUnitsOf(code), code).toBe(1)
    }
    for (const code of ['bhd', 'jod', 'omr', 'tnd']) {
      expect(minorUnitsOf(code), code).toBe(1000)
    }
    expect(formatAmount(500, 'isk', 'en')).toMatch(/^ISK\s5$/)
  })

  it('charges ISK and UGX only in whole units, and every other currency in its smallest one', () => {
    expect(chargeStepOf('isk')).toBe(100)
    expect(chargeStepOf('UGX')).toBe(100)
    for (const code of ['usd', 'jpy', 'kwd', 'lbp', 'huf']) {
      expect(chargeStepOf(code), code).toBe(1)
    }
    expect(formatAmount(211600, 'isk', 'en')).toMatch(/^ISK\s2,116$/)
    expect(formatAmount(1234, 'kwd', 'en')).toMatch(/^KWD\s1\.234$/)
  })
})

describe('an amount typed in the major unit', () => {
  it('is counted in the minor unit, whole or decimal', () => {
    expect(minorOf('12.5', 'usd')).toBe(1250)
    expect(minorOf(' 4.35 ', 'usd')).toBe(435)
    expect(minorOf('2500', 'jpy')).toBe(2500)
    expect(minorOf('1.234', 'kwd')).toBe(1234)
  })

  it('is nothing when blank or not a number', () => {
    expect(minorOf('', 'usd')).toBeNull()
    expect(minorOf('   ', 'usd')).toBeNull()
    expect(minorOf('12,50', 'usd')).toBeNull()
    expect(minorOf('Infinity', 'usd')).toBeNull()
  })

  it('reads back as it would be typed', () => {
    expect(typedOf(1250, 'usd')).toBe('12.5')
    expect(typedOf(2500, 'jpy')).toBe('2500')
    expect(minorOf(typedOf(1999, 'eur'), 'eur')).toBe(1999)
  })
})
