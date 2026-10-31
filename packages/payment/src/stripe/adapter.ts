import Stripe from 'stripe'

import type { Config, Payload, SanitizedConfig } from 'payload'

import { paymentOptions } from '../options'

/**
 * The Stripe API version every module's calls go out on: the installed SDK's
 * pin, which its types describe, so the two cannot drift. A site's
 * webhook endpoint is created on it (the boot report and the deployment guide
 * name it), and it moves with the catalog's `stripe` major.
 */
export const STRIPE_API_VERSION: string = Stripe.API_VERSION

/**
 * The processor as the plugin holds it: `plugin-ecommerce`'s adapter shape,
 * less the orders methods (each module charges in its own flow). `client()`
 * builds a client per call, so nothing reaches Stripe before a charge does.
 */
export type StripeAdapter = {
  name: 'stripe'
  /** A client on the secret key, identified to Stripe as this site. */
  client: () => Stripe
  /** The key a page mounts Stripe.js with; none where no page collects a card. */
  publishableKey?: string
  /** What the webhook route verifies signatures with; without it the route answers 500 and runs nothing. */
  webhookSecret?: string
}

export type StripeAdapterArgs = {
  /** How the integration names itself to Stripe; default this plugin at its repository's URL. */
  appInfo?: Stripe.StripeConfig['appInfo']
  publishableKey?: string
  secretKey: string
  webhookSecret?: string
}

/** The adapter a site builds from its keys. */
export const stripeAdapter = ({
  appInfo,
  publishableKey,
  secretKey,
  webhookSecret,
}: StripeAdapterArgs): StripeAdapter => ({
  name: 'stripe',
  client: () =>
    new Stripe(secretKey, {
      apiVersion: Stripe.API_VERSION,
      // The integration names itself to Stripe, not the site it runs.
      appInfo: appInfo ?? {
        name: '@pravahaone/payload-payment',
        url: 'https://github.com/pravahaone/payload-plugins',
      },
      // The SDK's 80 s, retried twice, would outlast a function's limit.
      timeout: 20_000,
    }),
  ...(publishableKey ? { publishableKey } : {}),
  ...(webhookSecret ? { webhookSecret } : {}),
})

type Source = Config | Payload | SanitizedConfig

/** Whether the site can charge through Stripe at all. */
export const stripeConfigured = (source: Source): boolean =>
  Boolean(paymentOptions(source).stripe)

/** The site's Stripe client; throws where none is configured, the last guard behind `stripeConfigured`. */
export const stripeOf = (source: Source): Stripe => {
  const adapter = paymentOptions(source).stripe
  if (!adapter) {
    throw new Error(
      'payment: no Stripe adapter is configured: pass `stripe: stripeAdapter({ secretKey, … })` to the payment plugin.',
    )
  }
  return adapter.client()
}

/** The key a page mounts Stripe.js with, or nothing where none was given. */
export const stripePublishableKeyOf = (source: Source): string | undefined =>
  paymentOptions(source).stripe?.publishableKey
