/**
 * A label a config gives for people to read: one string for every locale,
 * or a record by locale code, the shape Payload takes for a label in a
 * config (`StaticLabel`).
 */
export type LocalizedLabel = Readonly<Record<string, string>> | string

/** Returns whether a label's text says something: not missing, not blank. */
const said = (text: string | undefined): text is string =>
  typeof text === 'string' && text.trim() !== ''

/**
 * Returns a label in `locale`: a string as it is; of a record, the
 * locale's own, else the default locale's, else the first that is not
 * blank, else an empty string. No locale reads the default one.
 */
export const getLocalizedLabel = (
  label: LocalizedLabel,
  locale: null | string | undefined,
  defaultLocale: string,
): string => {
  if (typeof label === 'string') return label
  const own = locale ? label[locale] : undefined
  if (said(own)) return own
  const fallback = label[defaultLocale]
  if (said(fallback)) return fallback
  return Object.values(label).find(said) ?? ''
}
