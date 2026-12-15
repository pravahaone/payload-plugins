import { getForLocale } from '@pravahaone/shared'

/**
 * The plugin's page strings, under the `location` namespace, for the app to
 * merge into its next-intl messages per request. A locale the plugin does
 * not ship reads its language's words, else English. The import attribute
 * is what Node's own loader asks of a JSON module, so the built package
 * loads without a bundler.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

/** Returns the plugin's page strings for `locale`. */
export const getLocationMessages = async (locale: string): Promise<object> =>
  (await getForLocale(MESSAGES, locale)()).default

/** The shape of the `location` namespace, for the app's typed message keys. */
export type LocationMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
