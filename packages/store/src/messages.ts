import { getForLocale } from '@pravahaone/shared'

/**
 * The plugin's page strings by locale, under the `store` namespace, for the
 * app to merge into its next-intl messages per request. A locale the plugin
 * does not ship reads its language's strings, else English.
 */
const MESSAGES: Record<string, () => Promise<{ default: object }>> = {
  en: () => import('../messages/en.json', { with: { type: 'json' } }),
  es: () => import('../messages/es.json', { with: { type: 'json' } }),
}

export const getStoreMessages = async (locale: string): Promise<object> =>
  (await getForLocale(MESSAGES, locale)()).default

export type StoreMessages = typeof import('../messages/en.json', {
  with: { type: 'json' },
})
