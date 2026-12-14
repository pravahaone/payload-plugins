import Stripe from 'stripe'
import { describe, expect, it } from 'vitest'

import { stripeResourceMissing } from '../src/stripe/client'

describe('stripeResourceMissing', () => {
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
    expect(stripeResourceMissing(missing)).toBe(true)
    expect(stripeResourceMissing(other)).toBe(false)
    expect(stripeResourceMissing(new Error('resource_missing'))).toBe(false)
    expect(stripeResourceMissing(undefined)).toBe(false)
  })
})
