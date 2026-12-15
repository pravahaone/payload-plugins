import { getForLocale } from '@pravahaone/shared'

/**
 * The plugin's front-end strings, under the `content` namespace, for an app
 * to merge into its next-intl messages per request. A locale the plugin
 * does not ship falls back to its language, else English.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

/** Returns the `content` namespace in one locale. */
export const getContentMessages = async (locale: string): Promise<object> =>
  (await getForLocale(MESSAGES, locale)()).default

/** The shape of the `content` namespace, for the app's typed message keys. */
export type ContentMessages = typeof import('../messages/en.json')
