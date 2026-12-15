import Stripe from 'stripe'
import { describe, expect, it } from 'vitest'

import { getPaymentMethod } from '../src/stripe/get-payment-method'
import { getStripePaidWith } from '../src/stripe/paid-with'

const charge = (type: string, card?: { brand: string; last4: string }) => ({
  created: 1_700_000_000,
  id: `ch_${type}`,
  payment_method_details: { card, type },
})

describe('getPaymentMethod', () => {
  it('names the instrument from the platform’s list, never the processor', () => {
    expect(getPaymentMethod('card')).toBe('card')
    expect(getPaymentMethod('link')).toBe('card')
    expect(getPaymentMethod('card_present')).toBe('card')
    expect(getPaymentMethod('us_bank_account')).toBe('bank-transfer')
    expect(getPaymentMethod('sepa_debit')).toBe('bank-transfer')
    expect(getPaymentMethod('paypal')).toBe('paypal')
    expect(getPaymentMethod('cashapp')).toBe('other')
    expect(getPaymentMethod(undefined)).toBe('other')
  })
})

describe('getStripePaidWith', () => {
  it('reads the charge behind an intent given by id, with its latest charge expanded', async () => {
    const asked: unknown[] = []
    const stripe = {
      paymentIntents: {
        retrieve: async (id: string, params: unknown) => {
          asked.push([id, params])
          return {
            id,
            latest_charge: charge('link', { brand: 'visa', last4: '4242' }),
          }
        },
      },
    }
    expect(await getStripePaidWith(stripe as never, 'pi_1')).toEqual({
      cardBrand: 'visa',
      cardLast4: '4242',
      chargeId: 'ch_link',
      method: 'card',
      paidAt: new Date(1_700_000_000 * 1000).toISOString(),
      processorMethod: 'link',
    })
    expect(asked).toEqual([['pi_1', { expand: ['latest_charge'] }]])
  })

  it('says what of the charge went back already, and that it is disputed', async () => {
    const paid = await getStripePaidWith({} as never, {
      latest_charge: {
        ...charge('card'),
        amount_refunded: 500,
        disputed: true,
      } as never,
    })
    expect(paid).toMatchObject({ amountRefunded: 500, disputed: true })
  })

  it('reads an intent in hand, fetching its charge when that is an id', async () => {
    const stripe = {
      charges: {
        retrieve: async (id: string) => ({ ...charge('us_bank_account'), id }),
      },
    }
    const paid = await getStripePaidWith(stripe as never, {
      latest_charge: 'ch_bank',
    })
    expect(paid).toMatchObject({
      chargeId: 'ch_bank',
      method: 'bank-transfer',
      processorMethod: 'us_bank_account',
    })
    expect(paid.cardBrand).toBeUndefined()
  })

  it('throws when the charge cannot be read, so a webhook is retried', async () => {
    const stripe = {
      paymentIntents: {
        retrieve: async () => {
          throw new Error('down')
        },
      },
    }
    await expect(getStripePaidWith(stripe as never, 'pi_down')).rejects.toThrow(
      'down',
    )
  })

  it('records an intent Stripe does not know as other, now: a retry would not help', async () => {
    const stripe = {
      paymentIntents: {
        retrieve: async () => {
          throw new Stripe.errors.StripeInvalidRequestError({
            code: 'resource_missing',
            message: 'No such payment_intent',
            type: 'invalid_request_error',
          })
        },
      },
    }
    const paid = await getStripePaidWith(stripe as never, 'pi_unknown')
    expect(paid.method).toBe('other')
    expect(paid.chargeId).toBeUndefined()
  })

  it('records an intent with no charge as other, now', async () => {
    const before = Date.now()
    const paid = await getStripePaidWith({} as never, { latest_charge: null })
    expect(paid.method).toBe('other')
    expect(paid.processorMethod).toBeUndefined()
    expect(paid.chargeId).toBeUndefined()
    expect(Date.parse(paid.paidAt)).toBeGreaterThanOrEqual(before)
  })
})
