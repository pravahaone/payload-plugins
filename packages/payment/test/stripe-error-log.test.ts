import Stripe from 'stripe'
import { describe, expect, it } from 'vitest'

import { sanitizeError } from '../src/stripe'

describe('a Stripe error as the log keeps it', () => {
  it('names what failed and drops the payment intent Stripe sends with it', () => {
    const error = Stripe.errors.StripeError.generate({
      code: 'payment_intent_unexpected_state',
      message: 'This PaymentIntent could not be canceled.',
      payment_intent: {
        id: 'pi_1',
        receipt_email: 'payer@example.com',
        shipping: { name: 'A Payer' },
      },
      type: 'invalid_request_error',
    } as never)
    // What a logger copies of the error itself: the payer's details.
    expect(JSON.stringify({ ...error })).toContain('payer@example.com')
    const logged = JSON.stringify(sanitizeError(error))
    expect(logged).toContain('payment_intent_unexpected_state')
    expect(logged).not.toContain('payer@example.com')
    expect(logged).not.toContain('A Payer')
  })

  it('keeps any other error whole', () => {
    const error = new Error('boom')
    expect(sanitizeError(error)).toEqual({ err: error })
  })
})
