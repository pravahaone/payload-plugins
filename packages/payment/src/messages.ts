import { shippedFor } from '@pravahaone/shared'

import en from '../messages/en.json' with { type: 'json' }
import es from '../messages/es.json' with { type: 'json' }

export type PaymentMessages = typeof en

/**
 * The module's UI strings, under the `payment` namespace, for the app to
 * merge into its next-intl messages per request: the ways to pay as the
 * server words them, and the form a member reports a payment with. A
 * locale the module does not ship reads its language's words, else
 * English. The import attribute is what Node's own loader asks of a JSON
 * module, so the built package loads without a bundler.
 */
const MESSAGES: Record<string, PaymentMessages> = { en, es }

/** The `payment` namespace in one locale, for the server's own wording. */
export const paymentMessagesIn = (locale: string): PaymentMessages =>
  shippedFor(MESSAGES, locale)

export const paymentMessages = (locale: string): Promise<object> =>
  Promise.resolve(paymentMessagesIn(locale))
