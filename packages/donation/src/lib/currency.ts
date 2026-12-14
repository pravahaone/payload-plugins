import {
  CURRENCY_CODES,
  type CurrencyCode,
} from '@pravahaone/payload-payment/lib'

/**
 * Returns whether a code is an ISO 4217 currency in lower case, one of the
 * payment plugin's `CURRENCY_CODES`, which the currency fields offer. The
 * codes checked come from Stripe's events and from other plugins as plain
 * strings.
 */
export const isCurrencyCode = (value: string): value is CurrencyCode =>
  (CURRENCY_CODES as readonly string[]).includes(value)
