import { getForLocale } from '@pravahaone/shared'

import en from '../messages/en.json' with { type: 'json' }
import es from '../messages/es.json' with { type: 'json' }

export type PaymentMessages = typeof en

// The import attributes above are what Node's own loader asks of a JSON
// module, so the built package loads without a bundler.
const MESSAGES: Record<string, PaymentMessages> = { en, es }

/** Returns the `payment` namespace in a locale, for the server's wording. */
export const getServerPaymentMessages = (locale: string): PaymentMessages =>
  getForLocale(MESSAGES, locale)

/**
 * Returns the plugin's page strings for a locale, under the `payment`
 * namespace, for the app to merge into its next-intl messages per request:
 * the ways to pay as the server words them, and the form a member reports a
 * payment with. A locale the plugin does not ship reads its language's
 * strings, else English.
 */
export const getPaymentMessages = (locale: string): Promise<object> =>
  Promise.resolve(getServerPaymentMessages(locale))
