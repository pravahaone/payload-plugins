import Stripe from 'stripe'

import { metadataPairOf, type MetadataPair } from './metadata-pair'

/**
 * The Stripe API version every call goes out on: the installed SDK's pin,
 * which its types describe. A site's webhook endpoint is created on it.
 */
export const STRIPE_API_VERSION: string = Stripe.API_VERSION

/**
 * `plugin-ecommerce`'s adapter shape, less the orders methods; `client()`
 * builds a client per call, so nothing reaches Stripe before a charge does.
 */
export type StripeAdapter = {
  name: 'stripe'
  apiVersion: string
  /** A client on the secret key, identified to Stripe as this site. */
  client: () => Stripe
  /** The key a page mounts Stripe.js with; none where no page collects a card. */
  publishableKey?: string
  siteMark?: MetadataPair
  /** What the webhook route verifies signatures with; without it the route answers 500 and runs nothing. */
  webhookSecret?: string
}

export type StripeAdapterArgs = {
  /** How the integration names itself to Stripe; default this plugin at its repository's URL. */
  appInfo?: Stripe.StripeConfig['appInfo']
  publishableKey?: string
  secretKey: string
  /** The metadata pair marking what this site makes at Stripe, for an account other sites share (`stripeSiteMark`). */
  siteMark?: MetadataPair
  webhookSecret?: string
}

/** The adapter a site builds from its keys. */
export const stripeAdapter = ({
  appInfo,
  publishableKey,
  secretKey,
  siteMark,
  webhookSecret,
}: StripeAdapterArgs): StripeAdapter => ({
  name: 'stripe',
  apiVersion: Stripe.API_VERSION,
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
  ...(siteMark ? { siteMark: metadataPairOf('siteMark', siteMark) } : {}),
  ...(webhookSecret ? { webhookSecret } : {}),
})
