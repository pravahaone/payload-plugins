/**
 * The module's UI strings, under the `store` namespace, for the app to
 * merge into its next-intl messages per request. A locale the module does
 * not ship falls back to English.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  bn: () => import('../messages/bn.json', { with: { type: 'json' } }),
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
  fr: () => import('../messages/fr.json', { with: { type: 'json' } }),
  hi: () => import('../messages/hi.json', { with: { type: 'json' } }),
  ta: () => import('../messages/ta.json', { with: { type: 'json' } }),
  te: () => import('../messages/te.json', { with: { type: 'json' } }),
}

export const storeMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

export type StoreMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
