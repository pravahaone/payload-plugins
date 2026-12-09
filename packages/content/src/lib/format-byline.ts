/** One of the names a byline carries: a biography it links, or a name printed as written. */
export type BylineEntry = { name?: null | string }

/**
 * How a collection credits its authors: `linked`, each a biography;
 * `printed`, names typed as they are shown, with no record behind them;
 * `mixed`, both, the printed names after the linked ones.
 */
export type BylineMode = 'linked' | 'mixed' | 'printed'

const BYLINE_MODES: readonly BylineMode[] = ['linked', 'mixed', 'printed']

/** A collection's byline mode, `linked` where the site names none; an unknown one is refused. */
export const bylineMode = (mode: BylineMode | undefined): BylineMode => {
  if (mode === undefined) return 'linked'
  if (!BYLINE_MODES.includes(mode)) {
    throw new Error(
      `byline: "${String(mode)}" is not one of ${BYLINE_MODES.join(', ')}.`,
    )
  }
  return mode
}

/** A document that credits its authors: `byline`, the biographies, and `printedByline`, the plain names. */
export type Bylined = {
  byline?: readonly (BylineEntry | number | string)[] | null
  printedByline?: readonly BylineEntry[] | null
}

/**
 * The names a document is credited to, the linked biographies first and
 * the printed names after them. A biography not populated, or a row with
 * no name, is left out.
 */
export const bylineNames = (doc: Bylined | null | undefined): string[] =>
  [...(doc?.byline ?? []), ...(doc?.printedByline ?? [])].flatMap((entry) =>
    entry && typeof entry === 'object' && typeof entry.name === 'string'
      ? [entry.name]
      : [],
  )

/**
 * The names a document is shown under, as one phrase in the page's
 * language: "A", "A and B", "A, B and C", by `Intl.ListFormat`, which knows
 * each language's conjunction and punctuation.
 */
export const formatByline = (
  doc: Bylined | null | undefined,
  locale: string,
): string => {
  const names = bylineNames(doc)
  if (names.length === 0) return ''
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
}
