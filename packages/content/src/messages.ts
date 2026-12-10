/**
 * The module's UI strings, under the `content` namespace, for the app to
 * merge into its next-intl messages per request. A locale the module does
 * not ship falls back to English.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

/** The `content` namespace in one locale. */
export const contentMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

/** The shape of the `content` namespace, for the app's typed message keys. */
export type ContentMessages = typeof import('../messages/en.json')
