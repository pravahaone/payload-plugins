import { describe, expect, it } from 'vitest'

import { currencyCodeOf } from '../src/lib/currencies'

describe("a plugin's currency option", () => {
  it('reads as a lower-case ISO 4217 code, US dollars when unset', () => {
    expect(currencyCodeOf('reservation', ' EUR ')).toBe('eur')
    expect(currencyCodeOf('payment', undefined)).toBe('usd')
  })

  it('is refused, naming the plugin, when it is no currency', () => {
    expect(() => currencyCodeOf('reservation', 'euro')).toThrow(
      'reservation: currency must be an ISO 4217 currency code such as usd, not euro.',
    )
  })
})
