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

export type ProfileMessages = typeof import('../messages/en.json')

/**
 * Returns the plugin's page strings for `locale`. In a language the plugin
 * does not ship, the English fallback leaves out `authUI`, which holds only
 * the account screens' strings the plugin words differently from their
 * library, so the library's own translation shows instead.
 */
export const profileMessages = async (locale: string): Promise<object> => {
  const shipped = MESSAGES[locale]
  if (shipped) return (await shipped()).default
  const { default: en } = (await MESSAGES.en!()) as { default: ProfileMessages }
  if (locale.split('-')[0] === 'en') return en
  const { authUI: _, ...rest } = en.profile
  return { profile: rest }
}
