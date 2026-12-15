import type Stripe from 'stripe'
import { describe, expect, it } from 'vitest'

import { getPaymentSummary } from '../src/payments/confirm'

/** An intent whose charge Stripe paid with the given instrument. */
const paidWith = (type: string, card?: { brand: string; last4: string }) =>
  ({
    latest_charge: {
      created: 1_700_000_000,
      id: 'ch_one',
      payment_method_details: { card, type },
    },
    status: 'succeeded',
  }) as unknown as Pick<Stripe.PaymentIntent, 'latest_charge' | 'status'>

describe("an order's payment", () => {
  it("records the platform's method, with Stripe's name beside it", async () => {
    const stripe = {} as Stripe
    expect(
      await getPaymentSummary(
        stripe,
        paidWith('card', { brand: 'visa', last4: '4242' }),
      ),
    ).toMatchObject({
      cardBrand: 'visa',
      cardLast4: '4242',
      method: 'card',
      processorMethod: 'card',
      status: 'paid',
    })
    expect(
      await getPaymentSummary(stripe, paidWith('us_bank_account')),
    ).toMatchObject({
      method: 'bank-transfer',
      processorMethod: 'us_bank_account',
    })
    expect(await getPaymentSummary(stripe, paidWith('cashapp'))).toMatchObject({
      method: 'other',
      processorMethod: 'cashapp',
    })
  })
})
