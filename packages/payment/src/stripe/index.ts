/**
 * The Stripe processor: its adapter, the account's Stripe customer, the
 * webhook route's registry and the refund and bank-feed handlers. It loads
 * the `stripe` SDK, an optional peer dependency the app installs; the
 * package's main entry does not.
 * @packageDocumentation
 */
export {
  STRIPE_API_VERSION,
  stripeAdapter,
  type StripeAdapter,
} from './adapter'
export {
  loggedError,
  stripeConfigured,
  stripeOf,
  stripePublishableKeyOf,
  stripeResourceMissing,
} from './client'
export { adoptStripeCustomer, ensureStripeCustomer } from './customer'
export { paymentMethodOf } from './method'
export { stripePaidWith, type StripePaidWith } from './paid-with'
export { stripeSiteMark } from './site-mark'
export {
  registerStripeWebhooks,
  STRIPE_WEBHOOK_PATH,
  stripeWebhookEndpoint,
  stripeWebhooksOf,
  type StripeWebhookHandler,
  type StripeWebhookHandlers,
} from './webhooks'
export { REFUND_STRIPE_WEBHOOKS } from '../refunds/webhooks'
export { feedTransactionOf, stripeBankFeed } from '../feed/stripe-feed'
