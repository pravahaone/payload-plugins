import type { Currency } from '@payloadcms/plugin-ecommerce/types'

import { getMinorUnits } from '@pravahaone/payload-payment/lib'

/**
 * Returns the ecommerce plugin's `Currency` for an ISO 4217 code, in either
 * case: its decimals as Stripe counts them (`getMinorUnits`), and its English
 * name and narrow symbol from `Intl`, so `USD` matches the ecommerce plugin's
 * own `USD` and any other code needs no table.
 */
export const createCurrency = (code: string): Currency => {
  const upper = code.trim().toUpperCase()
  const format = new Intl.NumberFormat('en', {
    currency: upper,
    currencyDisplay: 'narrowSymbol',
    style: 'currency',
  })
  return {
    code: upper,
    decimals: Math.round(Math.log10(getMinorUnits(upper))),
    label: new Intl.DisplayNames('en', { type: 'currency' }).of(upper) ?? upper,
    symbol:
      format.formatToParts(0).find((part) => part.type === 'currency')?.value ??
      upper,
  }
}
