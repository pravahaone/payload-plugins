import type { Currency } from '@payloadcms/plugin-ecommerce/types'

import { minorUnitsOf } from '@pravahaone/payload-payment/lib'

/**
 * The ecommerce plugin's `Currency` for an ISO 4217 code, in either case:
 * its decimals as Stripe counts them (`minorUnitsOf`), and its English name
 * and narrow symbol from `Intl`, so `USD` is the plugin's own `USD` and any
 * other code needs no table.
 */
export const currencyFor = (code: string): Currency => {
  const upper = code.trim().toUpperCase()
  const format = new Intl.NumberFormat('en', {
    currency: upper,
    currencyDisplay: 'narrowSymbol',
    style: 'currency',
  })
  return {
    code: upper,
    decimals: Math.round(Math.log10(minorUnitsOf(upper))),
    label: new Intl.DisplayNames('en', { type: 'currency' }).of(upper) ?? upper,
    symbol:
      format.formatToParts(0).find((part) => part.type === 'currency')?.value ??
      upper,
  }
}
