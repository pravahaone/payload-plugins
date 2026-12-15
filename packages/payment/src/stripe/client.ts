import type Stripe from 'stripe'

import type { Config, Payload, SanitizedConfig } from 'payload'

import { getPaymentOptions } from '../options'

type Source = Config | Payload | SanitizedConfig

/** Returns the Stripe adapter among the app's processors, if it lists one. */
const findStripeAdapter = (source: Source) =>
  getPaymentOptions(source).processors.find(({ name }) => name === 'stripe')

/** Returns whether the app can charge through Stripe at all. */
export const isStripeConfigured = (source: Source): boolean =>
  Boolean(findStripeAdapter(source))

/** Returns the app's Stripe client; throws where none is configured. */
export const getStripeClient = (source: Source): Stripe => {
  const adapter = findStripeAdapter(source)
  if (!adapter) {
    throw new Error(
      'payment: no Stripe adapter is configured: pass `processors: [stripeAdapter({ secretKey, … })]` to the payment plugin.',
    )
  }
  return adapter.client()
}

/** Returns the key a page mounts Stripe.js with, or `undefined`. */
export const getStripePublishableKey = (source: Source): string | undefined =>
  findStripeAdapter(source)?.publishableKey

/**
 * Returns whether Stripe answered that the thing asked for does not exist: an
 * answer that will not change, so not one to retry. Read from the error's
 * fields, not its class, so the main entry loads without the SDK.
 */
export const isStripeResourceMissing = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'type' in error &&
  error.type === 'StripeInvalidRequestError' &&
  'code' in error &&
  error.code === 'resource_missing'

/**
 * Returns what a log keeps of an error: a Stripe error's type, code,
 * message and request id, and any other error whole. A Stripe error keeps
 * the object it was about as its own property (a payment intent with the
 * payer's name, email and address), and a logger copies every property.
 * Read from the error's fields, not its class, so the main entry loads
 * without the SDK.
 */
export const sanitizeError = (error: unknown): Record<string, unknown> =>
  error instanceof Error &&
  'type' in error &&
  typeof error.type === 'string' &&
  error.type.startsWith('Stripe')
    ? {
        stripeError: {
          code: 'code' in error ? error.code : undefined,
          message: error.message,
          requestId: 'requestId' in error ? error.requestId : undefined,
          type: error.type,
        },
      }
    : { err: error }
