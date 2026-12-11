import type { APIError } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import type { PricingError } from '../lib/pricing'

/**
 * What an endpoint answers when `quote` cannot price a request. The page
 * checks the amount before it sends it and says which bound was missed, in
 * the visitor's currency; this is the backstop, so it names the problem and
 * carries no amount: a refusal's values are language-free, and an amount is
 * not until it is formatted.
 */
export const pricingRefusal = (error: PricingError): APIError => {
  switch (error.problem) {
    case 'aboveMaximum':
      return refuse(400, 'reservation.refusals.amountTooHigh', error.message)
    case 'amountNeeded':
      return refuse(400, 'reservation.refusals.amountNeeded', error.message)
    case 'belowMinimum':
      return refuse(400, 'reservation.refusals.amountTooLow', error.message)
    case 'notSet':
      return refuse(400, 'reservation.refusals.notSetUp', error.message)
    case 'wholeUnits':
      return refuse(400, 'reservation.refusals.wholeUnits', error.message)
  }
}
