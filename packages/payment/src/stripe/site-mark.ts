import type { Config, Payload, SanitizedConfig } from 'payload'

import { getPaymentOptions } from '../options'

/**
 * Returns the app's mark at Stripe, the `siteMark` pair of its Stripe
 * adapter, for a Stripe account other apps share: Stripe sends every event
 * of an account to every endpoint on it.
 *
 * `metadata` is the pair to write on a Checkout session, a payment intent
 * or a subscription the app makes, empty where the app has no mark.
 * `madeElsewhere` says whether an object's metadata carries the mark's key
 * with another value, so another app made it and a handler leaves it alone;
 * an object without the key, such as one made before the mark was set, is
 * taken as the app's own. The mark is a fixed name, never the app's
 * address, since a subscription carries it for as long as it runs.
 */
export const getStripeSiteMark = (
  source: Config | Payload | SanitizedConfig,
): {
  madeElsewhere: (
    metadata: null | Record<string, string> | undefined,
  ) => boolean
  metadata: Record<string, string>
} => {
  const mark = getPaymentOptions(source).processors.find(
    ({ name }) => name === 'stripe',
  )?.siteMark
  return {
    madeElsewhere: (metadata) =>
      Boolean(
        mark &&
        metadata &&
        Object.hasOwn(metadata, mark.key) &&
        metadata[mark.key] !== mark.value,
      ),
    metadata: mark ? { [mark.key]: mark.value } : {},
  }
}
