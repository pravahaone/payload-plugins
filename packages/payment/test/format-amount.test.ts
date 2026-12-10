import { describe, expect, it } from 'vitest'

import {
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
