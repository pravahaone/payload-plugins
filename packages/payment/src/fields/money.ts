import type { NumberFieldSingleValidation, Option } from 'payload'
import { number } from 'payload/shared'

import { CURRENCY_CODES } from '../lib/currencies'
import { chargeStepOf } from '../lib/format-amount'

/**
 * Refuses a fraction: an amount is a whole number of its currency's
 * smallest unit (`minorUnitsOf`). Payload's own checks on a number run first.
 */
export const wholeAmount: NumberFieldSingleValidation = (value, args) => {
  const checked = number(value as never, args as never)
  if (checked !== true) return checked
  return value == null || Number.isInteger(value)
    ? true
    : args.req.t('payment:wholeAmount' as never)
}

/**
 * `wholeAmount` for an amount Stripe will charge: also a multiple of the
 * currency's charge step (`chargeStepOf`), so a price in ISK ends in 00.
 * The currency is `currency` for a field with one fixed, else the
 * `currency` field beside this one; with neither, only `wholeAmount`
 * holds. Money recorded after it arrived, such as a bank row, keeps
 * `wholeAmount`: it is never charged.
 */
export const chargeableAmount =
  (currency?: string): NumberFieldSingleValidation =>
  (value, args) => {
    const whole = wholeAmount(value, args)
    if (whole !== true || value == null) return whole
    const code =
      currency ??
      (args.siblingData as undefined | { currency?: unknown })?.currency
    if (typeof code !== 'string') return true
    const step = chargeStepOf(code)
    return value % step === 0
      ? true
      : args.req.t(
          'payment:wholeCharge' as never,
          { currency: code.toUpperCase(), step } as never,
        )
  }

/** A currency select's options; the label is the code, the same in every language. */
export const currencyOptions = (): Option[] =>
  CURRENCY_CODES.map((code) => ({ label: code.toUpperCase(), value: code }))
