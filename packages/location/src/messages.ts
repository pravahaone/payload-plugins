/**
 * The module's UI strings, under the `location` namespace, for the app to
 * merge into its next-intl messages per request. A locale the module does
 * not ship falls back to English. The import attribute is what Node's own
 * loader asks of a JSON module, so the built package loads without a bundler.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

/** The `location` namespace in one locale. */
export const locationMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

/** The shape of the `location` namespace, for the app's typed message keys. */
export type LocationMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
