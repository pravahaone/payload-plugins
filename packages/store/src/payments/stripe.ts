import { stripeAdapter } from '@payloadcms/plugin-ecommerce/payments/stripe'
import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import type { Field } from 'payload'

import { tr } from '../translations/labels'
import { confirmStoreOrder } from './confirm'
import { initiateStorePayment } from './initiate'

/**
 * Returns the ecommerce plugin's Stripe adapter with this plugin's two steps:
 * `initiatePayment` opens a Stripe Checkout session for the order's total
 * (subtotal less discounts, plus tax and shipping) on the account's Stripe
 * customer, and `confirmOrder` records the order once Stripe says the card
 * was held. The transaction's `stripe` group gains the session's id.
 *
 * The adapter's own webhook endpoint is not mounted: the events the plugin
 * needs are registered on the payment plugin's webhook route. The Stripe
 * keys are the payment plugin's, so none is given here.
 */
export const storeStripeAdapter = (currencyCode: string): PaymentAdapter => ({
  ...stripeAdapter({
    groupOverrides: {
      fields: ({ defaultFields }) => [
        // Stripe events find a transaction by its PaymentIntent, and the
        // return from Stripe's page by its session: both are indexed, and
        // one PaymentIntent pays one transaction.
        ...defaultFields.map((field): Field =>
          field.type === 'text' && field.name === 'paymentIntentID'
            ? { ...field, index: true, unique: true }
            : field,
        ),
        {
          name: 'checkoutSessionID',
          type: 'text',
          index: true,
          admin: { readOnly: true },
          label: tr('store:transactions.checkoutSessionID'),
        },
      ],
    },
    publishableKey: '',
    secretKey: '',
  }),
  confirmOrder: confirmStoreOrder,
  endpoints: [],
  initiatePayment: initiateStorePayment(currencyCode),
})
