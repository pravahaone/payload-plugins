/**
 * The plugin's page strings, under the `profile` namespace, for the app to
 * merge into its next-intl messages per request. A locale the plugin does
 * not ship falls back to English. The import attribute is what Node's own
 * loader asks of a JSON module, so the built package loads without a bundler.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

export const profileMessages = async (locale: string): Promise<object> =>
  (await (MESSAGES[locale] ?? MESSAGES.en!)()).default

export type ProfileMessages = typeof import('../messages/en.json')
