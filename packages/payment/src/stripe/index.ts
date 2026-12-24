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
  sanitizeError,
  isStripeConfigured,
  getStripeClient,
  getStripePublishableKey,
  isStripeResourceMissing,
} from './client'
export { linkStripeCustomer, ensureStripeCustomer } from './customer'
export { getPaymentMethod } from './get-payment-method'
export { getStripeCheckoutLocale, getStripePortalLocale } from './page-locale'
export { getStripePaidWith, type StripePaidWith } from './paid-with'
export { getStripeSiteMark } from './site-mark'
export {
  registerStripeWebhooks,
  STRIPE_WEBHOOK_PATH,
  getStripeWebhooks,
  type StripeWebhookHandler,
  type StripeWebhookHandlers,
} from './webhooks'
export { REFUND_STRIPE_WEBHOOKS } from '../refunds/webhooks'
export { stripeBankFeed } from '../feed/stripe-feed'
