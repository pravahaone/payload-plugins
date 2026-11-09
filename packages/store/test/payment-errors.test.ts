import { describe, expect, it } from 'vitest'

import { paymentErrorKey } from '../src/lib/payment-errors'

describe('paymentErrorKey', () => {
  it('names a decline by its reason, then by its code', () => {
    expect(
      paymentErrorKey({
        code: 'card_declined',
        decline_code: 'insufficient_funds',
        type: 'card_error',
      }),
    ).toBe('insufficientFunds')
    expect(
      paymentErrorKey({
        code: 'card_declined',
        decline_code: 'generic_decline',
        type: 'card_error',
      }),
    ).toBe('declined')
    expect(paymentErrorKey({ code: 'expired_card', type: 'card_error' })).toBe(
      'expired',
    )
    expect(
      paymentErrorKey({
        code: 'payment_intent_authentication_failure',
        type: 'invalid_request_error',
      }),
    ).toBe('authentication')
  })

  it('sends a field left incomplete back to the form, and knows nothing else', () => {
    expect(paymentErrorKey({ type: 'validation_error' })).toBe('incomplete')
    expect(paymentErrorKey({ code: 'rate_limit', type: 'api_error' })).toBe(
      null,
    )
  })
})
