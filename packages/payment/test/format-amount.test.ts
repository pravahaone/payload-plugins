import { describe, expect, it } from 'vitest'

import { CURRENCY_CODES } from '../src/lib/currencies'
import {
  getChargeStep,
  formatAmount,
  parseAmount,
  getMinorUnits,
  formatAmountInput,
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
    const getDigits = (code: string) =>
      /\.(\d+)/.exec(formatAmount(1, code, 'en'))?.[1]?.length ?? 0
    const charged = (code: string) =>
      Math.round(Math.log10(getMinorUnits(code) / getChargeStep(code)))
    expect(
      CURRENCY_CODES.filter((code) => getDigits(code) !== charged(code)),
    ).toEqual([])
  })

  it('drops the fraction from a whole amount when asked, and only then', () => {
    expect(formatAmount(2500, 'usd', 'en-US', { trimWhole: true })).toBe('$25')
    expect(formatAmount(2550, 'usd', 'en-US', { trimWhole: true })).toBe(
      '$25.50',
    )
  })
})

describe('getMinorUnits', () => {
  it('counts as Stripe does: hundredths, none for the yen, hundredths for the króna', () => {
    expect(getMinorUnits('usd')).toBe(100)
    expect(getMinorUnits('JPY')).toBe(1)
    expect(getMinorUnits('kwd')).toBe(1000)
    expect(getMinorUnits('isk')).toBe(100)
    expect(getMinorUnits('ugx')).toBe(100)
    // Whatever the runtime's ICU says of them.
    for (const code of ['cop', 'huf', 'idr', 'pkr', 'rsd']) {
      expect(getMinorUnits(code)).toBe(100)
    }
    // Stripe counts these in hundredths though the runtime gives them none.
    for (const code of ['all', 'lak', 'lbp', 'mmk', 'sos', 'yer']) {
      expect(getMinorUnits(code), code).toBe(100)
    }
    for (const code of ['bif', 'clp', 'krw', 'vnd', 'xaf', 'xof']) {
      expect(getMinorUnits(code), code).toBe(1)
    }
    for (const code of ['bhd', 'jod', 'omr', 'tnd']) {
      expect(getMinorUnits(code), code).toBe(1000)
    }
    expect(formatAmount(500, 'isk', 'en')).toMatch(/^ISK\s5$/)
  })

  it('charges ISK and UGX only in whole units, and every other currency in its smallest one', () => {
    expect(getChargeStep('isk')).toBe(100)
    expect(getChargeStep('UGX')).toBe(100)
    for (const code of ['usd', 'jpy', 'kwd', 'lbp', 'huf']) {
      expect(getChargeStep(code), code).toBe(1)
    }
    expect(formatAmount(211600, 'isk', 'en')).toMatch(/^ISK\s2,116$/)
    expect(formatAmount(1234, 'kwd', 'en')).toMatch(/^KWD\s1\.234$/)
  })
})

describe('an amount typed in the major unit', () => {
  it('is counted in the minor unit, whole or decimal', () => {
    expect(parseAmount('12.5', 'usd')).toBe(1250)
    expect(parseAmount(' 4.35 ', 'usd')).toBe(435)
    expect(parseAmount('2500', 'jpy')).toBe(2500)
    expect(parseAmount('1.234', 'kwd')).toBe(1234)
  })

  it('is nothing when blank or not a number', () => {
    expect(parseAmount('', 'usd')).toBeNull()
    expect(parseAmount('   ', 'usd')).toBeNull()
    expect(parseAmount('12,50', 'usd')).toBeNull()
    expect(parseAmount('Infinity', 'usd')).toBeNull()
    // A number JavaScript reads that no one types as a sum of money.
    expect(parseAmount('1e3', 'usd')).toBeNull()
    expect(parseAmount('0x10', 'usd')).toBeNull()
    expect(parseAmount('.', 'usd')).toBeNull()
  })

  it('refuses more decimals than the currency has', () => {
    expect(parseAmount('10.999', 'usd')).toBeNull()
    expect(parseAmount('2500.5', 'jpy')).toBeNull()
    expect(parseAmount('1.2345', 'kwd')).toBeNull()
    expect(parseAmount('10.', 'usd')).toBe(1000)
    expect(parseAmount('-12.50', 'usd')).toBe(-1250)
  })

  it('reads back as it would be typed', () => {
    expect(formatAmountInput(1250, 'usd')).toBe('12.5')
    expect(formatAmountInput(2500, 'jpy')).toBe('2500')
    expect(parseAmount(formatAmountInput(1999, 'eur'), 'eur')).toBe(1999)
  })
})
