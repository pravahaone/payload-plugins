import type { APIError } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import type { PricingError } from '../lib/pricing'

/**
 * Creates the refusal an endpoint answers when `quoteBooking` cannot price a
 * request. The page checks the amount before sending and names the missed bound
 * in the visitor's currency; this refusal is the fallback, so it names the
 * problem without the amount, since a refusal's values carry no language and a
 * formatted amount does.
 */
export const createPricingRefusal = (error: PricingError): APIError => {
  switch (error.problem) {
    case 'aboveMaximum':
      return createRefusalError(
        400,
        'reservation.refusals.amountTooHigh',
        error.message,
      )
    case 'amountNeeded':
      return createRefusalError(
        400,
        'reservation.refusals.amountNeeded',
        error.message,
      )
    case 'belowMinimum':
      return createRefusalError(
        400,
        'reservation.refusals.amountTooLow',
        error.message,
      )
    case 'notSet':
      return createRefusalError(
        400,
        'reservation.refusals.notSetUp',
        error.message,
      )
    case 'wholeUnits':
      return createRefusalError(
        400,
        'reservation.refusals.wholeUnits',
        error.message,
      )
  }
}
