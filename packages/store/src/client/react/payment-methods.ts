import type { PaymentAdapterClient } from '@payloadcms/plugin-ecommerce/types'

import { PICKUP_PAYMENT_METHOD } from '../../lib/hold'

/**
 * The Stripe adapter as the browser knows it: the name of the endpoints
 * under `/api/payments/stripe` and the two steps it offers. Declared apart
 * from the server adapter, whose module loads the Stripe SDK.
 */
const STORE_STRIPE_CLIENT: PaymentAdapterClient = {
  confirmOrder: true,
  initiatePayment: true,
  label: 'Card',
  name: 'stripe',
}

/**
 * The browser side of paying when the order is collected. Always declared:
 * whether the app takes it, and for which order, the server says in the
 * quote and again when asked.
 */
const STORE_PICKUP_CLIENT: PaymentAdapterClient = {
  confirmOrder: true,
  initiatePayment: true,
  label: 'Pay when collected',
  name: PICKUP_PAYMENT_METHOD,
}

/**
 * The plugin's payment methods, in the order the payment step offers them,
 * for the ecommerce plugin's provider that the app mounts.
 */
export const STORE_PAYMENT_METHODS: PaymentAdapterClient[] = [
  STORE_STRIPE_CLIENT,
  STORE_PICKUP_CLIENT,
]
