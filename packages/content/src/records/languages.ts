/**
 * A language a record's text may be marked in, as the panel's select
 * offers it: a tag and the label it shows.
 */
export type MarkedLanguageOption = {
  /** The panel's label: a key in the `content` namespace, or a plain string for a site's own. */
  label: string
  /** A BCP 47 tag: `bn`, `sa`, `hi-Latn`. */
  value: string
}

/**
 * The languages a name in its own script or a quote's original may be
 * marked in, those the platform's rich-text mark offers too, each labeled in the panel's language.
 */
export const MARKED_LANGUAGE_OPTIONS: readonly MarkedLanguageOption[] = [
  'sa',
  'hi',
  'bn',
  'es',
  'fr',
].map((value) => ({ label: `content:languages.${value}`, value }))
