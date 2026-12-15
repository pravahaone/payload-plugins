import Stripe from 'stripe'
import { describe, expect, it } from 'vitest'

import { isStripeResourceMissing } from '../src/stripe/client'

describe('isStripeResourceMissing', () => {
  it("knows Stripe's answer that the thing asked for does not exist", () => {
    const missing = new Stripe.errors.StripeInvalidRequestError({
      code: 'resource_missing',
      message: 'No such customer',
      type: 'invalid_request_error',
    })
    const other = new Stripe.errors.StripeInvalidRequestError({
      code: 'parameter_invalid_empty',
      message: 'Missing a value',
      type: 'invalid_request_error',
    })
    expect(isStripeResourceMissing(missing)).toBe(true)
    expect(isStripeResourceMissing(other)).toBe(false)
    expect(isStripeResourceMissing(new Error('resource_missing'))).toBe(false)
    expect(isStripeResourceMissing(undefined)).toBe(false)
  })
})
