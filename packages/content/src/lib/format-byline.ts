/** One name of a byline: a linked biography, or a name printed as written. */
export type BylineEntry = { name?: null | string }

/**
 * How a collection credits its authors: biographies (`linked`), names
 * typed as shown (`printed`), or both, printed after linked (`mixed`).
 */
export type BylineMode = 'linked' | 'mixed' | 'printed'

const BYLINE_MODES: readonly BylineMode[] = ['linked', 'mixed', 'printed']

/** Returns a byline mode, `linked` by default; throws on an unknown one. */
export const resolveBylineMode = (mode: BylineMode | undefined): BylineMode => {
  if (mode === undefined) return 'linked'
  if (!BYLINE_MODES.includes(mode)) {
    throw new Error(
      `byline: "${String(mode)}" is not one of ${BYLINE_MODES.join(', ')}.`,
    )
  }
  return mode
}

/** A document with a byline: `byline`, biographies; `printedByline`, names. */
export type Bylined = {
  byline?: readonly (BylineEntry | number | string)[] | null
  printedByline?: readonly BylineEntry[] | null
}

/**
 * Returns the names a document credits, biographies then printed names; an
 * unpopulated or nameless row is left out.
 */
export const getBylineNames = (doc: Bylined | null | undefined): string[] =>
  [...(doc?.byline ?? []), ...(doc?.printedByline ?? [])].flatMap((entry) =>
    entry && typeof entry === 'object' && typeof entry.name === 'string'
      ? [entry.name]
      : [],
  )

/** Returns the names as one phrase in the page's language ("A, B and C"). */
export const formatByline = (
  doc: Bylined | null | undefined,
  locale: string,
): string => {
  const names = getBylineNames(doc)
  if (names.length === 0) return ''
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
}
