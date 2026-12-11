/**
 * A language a record's text may be marked in, as the panel's select
 * offers it: a tag and the label it shows.
 */
export type MarkedLanguageOption = {
  /** The panel's label: a key in the `content` namespace, or a plain string. */
  label: string
  /** A BCP 47 tag: `bn`, `sa`, `hi-Latn`. */
  value: string
}

/**
 * The default languages a name in its own script or a quote's original may
 * be marked in: none, so neither field is added. An app passes its own as
 * `records.languages`.
 */
export const MARKED_LANGUAGE_OPTIONS: readonly MarkedLanguageOption[] = []
