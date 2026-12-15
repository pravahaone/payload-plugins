import { describe, expect, it } from 'vitest'

import { resolveCurrencyCode } from '../src/lib/currencies'

describe("a plugin's currency option", () => {
  it('reads as a lower-case ISO 4217 code, US dollars when unset', () => {
    expect(resolveCurrencyCode('reservation', ' EUR ')).toBe('eur')
    expect(resolveCurrencyCode('payment', undefined)).toBe('usd')
  })

  it('is refused, naming the plugin, when it is no currency', () => {
    expect(() => resolveCurrencyCode('reservation', 'euro')).toThrow(
      'reservation: currency must be an ISO 4217 currency code such as usd, not euro.',
    )
  })
})
