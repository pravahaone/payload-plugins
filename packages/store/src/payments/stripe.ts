import { stripeAdapter } from '@payloadcms/plugin-ecommerce/payments/stripe'
import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'

import { confirmStoreOrder } from './confirm'
import { initiateStorePayment } from './initiate'

/**
 * The plugin's Stripe adapter with the module's own two steps: `initiatePayment` opens a PaymentIntent for the order's
 * total (subtotal less discounts, plus tax and shipping) on the
 * account's Stripe customer from `@pravahaone/payload-payment`, and `confirmOrder`
 * records the order once Stripe says it was paid. The adapter's `stripe`
 * group on transactions is kept as the plugin shapes it; its webhook
 * endpoint is not mounted, since the events the store needs are
 * registered on the payment plugin's one route. The keys are the payment
 * plugin's: the two methods of the plugin's own that would read them are
 * the two the store replaces, so none is given here.
 */
export const storeStripeAdapter = (currencyCode: string): PaymentAdapter => ({
  ...stripeAdapter({ publishableKey: '', secretKey: '' }),
  confirmOrder: confirmStoreOrder,
  endpoints: [],
  initiatePayment: initiateStorePayment(currencyCode),
})
