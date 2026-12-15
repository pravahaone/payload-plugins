import type { NumberFieldSingleValidation, Option } from 'payload'
import { number } from 'payload/shared'

import { CURRENCY_CODES } from '../lib/currencies'
import { getChargeStep } from '../lib/format-amount'

/**
 * Refuses a fraction: an amount is a whole number of its currency's
 * smallest unit (`getMinorUnits`). Payload's own checks on a number run first.
 */
export const validateWholeAmount: NumberFieldSingleValidation = (
  value,
  args,
) => {
  const checked = number(value as never, args as never)
  if (checked !== true) return checked
  return value == null || Number.isInteger(value)
    ? true
    : args.req.t('payment:wholeAmount' as never)
}

/**
 * Returns a validator for an amount Stripe will charge: `validateWholeAmount`,
 * and a multiple of the currency's charge step (`getChargeStep`), so a price
 * in ISK ends in 00. The currency is `currency` for a field with one fixed,
 * else the `currency` field beside this one; with neither, only
 * `validateWholeAmount` holds. Money recorded after it arrived, such as a
 * bank payment, keeps `validateWholeAmount`: it is never charged.
 */
export const chargeableAmount =
  (currency?: string): NumberFieldSingleValidation =>
  (value, args) => {
    const whole = validateWholeAmount(value, args)
    if (whole !== true || value == null) return whole
    const code =
      currency ??
      (args.siblingData as undefined | { currency?: unknown })?.currency
    if (typeof code !== 'string') return true
    const step = getChargeStep(code)
    return value % step === 0
      ? true
      : args.req.t(
          'payment:wholeCharge' as never,
          { currency: code.toUpperCase(), step } as never,
        )
  }

/** Returns a currency select's options, labelled by code in every language. */
export const getCurrencyOptions = (): Option[] =>
  CURRENCY_CODES.map((code) => ({ label: code.toUpperCase(), value: code }))
