/**
 * The module's UI strings, under the `reservation` namespace, for the app to
 * merge into its next-intl messages per request. A locale the module does
 * not ship falls back to English.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

export const reservationMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

export type ReservationMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
