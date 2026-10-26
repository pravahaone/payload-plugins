/**
 * The module's UI strings, under the `location` namespace, for the app to
 * merge into its next-intl messages per request. A locale the module does
 * not ship falls back to English. The import attribute is what Node's own
 * loader asks of a JSON module, so the built package loads without a bundler.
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

/** The `location` namespace in one locale. */
export const locationMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

/** The shape of the `location` namespace, for the app's typed message keys. */
export type LocationMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
