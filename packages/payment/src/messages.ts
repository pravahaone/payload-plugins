/**
 * The module's UI strings, under the `payment` namespace, for the app to
 * merge into its next-intl messages per request: the ways to pay as the
 * server words them, and the form a member reports a payment with. A
 * locale the module does not ship falls back to English.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

export const paymentMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

export type PaymentMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
