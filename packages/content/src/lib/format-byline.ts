/** One of the records a byline names: a name, and where the record sends the reader. */
export type BylineEntry = { name?: null | string }

/**
 * The names a post is shown under, as one phrase in the page's language:
 * "A", "A and B", "A, B and C", by `Intl.ListFormat`, which knows each
 * language's conjunction and punctuation. A record with no name is left out.
 */
export const formatByline = (
  byline: readonly (BylineEntry | number | string)[] | null | undefined,
  locale: string,
): string => {
  const names = (byline ?? []).flatMap((entry) =>
    entry && typeof entry === 'object' && typeof entry.name === 'string'
      ? [entry.name]
      : [],
  )
  if (names.length === 0) return ''
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
}
