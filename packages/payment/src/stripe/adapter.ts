import Stripe from 'stripe'

import { requireValidMetadataPair, type MetadataPair } from './metadata-pair'

/**
 * The Stripe API version every call goes out on: the installed SDK's pin,
 * which its types describe. An app's webhook endpoint is created on it.
 */
export const STRIPE_API_VERSION: string = Stripe.API_VERSION

/**
 * The Stripe adapter, shaped as Payload's ecommerce plugin's without orders.
 * `client()` builds a client per call: nothing reaches Stripe before a charge.
 */
export type StripeAdapter = {
  name: 'stripe'
  apiVersion: string
  /** Returns a client on the secret key, identified to Stripe by `appInfo`. */
  client: () => Stripe
  /** The key a page mounts Stripe.js with; none where no page takes a card. */
  publishableKey?: string
  siteMark?: MetadataPair
  /** The webhook signing secret; without it the webhook route answers 500. */
  webhookSecret?: string
}

export type StripeAdapterArgs = {
  /**
   * How the integration names itself to Stripe: the plugin, not the app.
   * @default the plugin's package name and repository URL
   */
  appInfo?: Stripe.StripeConfig['appInfo']
  publishableKey?: string
  secretKey: string
  /** The pair marking what this app makes at Stripe (`getStripeSiteMark`). */
  siteMark?: MetadataPair
  webhookSecret?: string
}

/** Returns the Stripe adapter for the `processors` option, built from keys. */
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
      appInfo: appInfo ?? {
        name: '@pravahaone/payload-payment',
        url: 'https://github.com/pravahaone/payload-plugins',
      },
      // The SDK's 80 s, retried twice, would outlast a function's limit.
      timeout: 20_000,
    }),
  ...(publishableKey ? { publishableKey } : {}),
  ...(siteMark
    ? { siteMark: requireValidMetadataPair('siteMark', siteMark) }
    : {}),
  ...(webhookSecret ? { webhookSecret } : {}),
})
