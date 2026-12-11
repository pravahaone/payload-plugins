import type Stripe from 'stripe'

import type { Config, Payload, SanitizedConfig } from 'payload'

import { paymentOptions } from '../options'

type Source = Config | Payload | SanitizedConfig

/** Returns the Stripe adapter among the app's processors, if it lists one. */
const stripeAdapterOf = (source: Source) =>
  paymentOptions(source).processors.find(({ name }) => name === 'stripe')

/** Returns whether the app can charge through Stripe at all. */
export const stripeConfigured = (source: Source): boolean =>
  Boolean(stripeAdapterOf(source))

/** The site's Stripe client; throws where none is configured, the last guard behind `stripeConfigured`. */
export const stripeOf = (source: Source): Stripe => {
  const adapter = stripeAdapterOf(source)
  if (!adapter) {
    throw new Error(
      'payment: no Stripe adapter is configured: pass `processors: [stripeAdapter({ secretKey, … })]` to the payment plugin.',
    )
  }
  return adapter.client()
}

/** The key a page mounts Stripe.js with, or nothing where none was given. */
export const stripePublishableKeyOf = (source: Source): string | undefined =>
  stripeAdapterOf(source)?.publishableKey
