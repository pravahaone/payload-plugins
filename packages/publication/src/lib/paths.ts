/**
 * A publication's address in `locale`, and an entry's beneath it: the
 * module's `basePath` (`publicationOptions(payload).basePath`), then each
 * segment. A segment a document lacks is left out, so an entry with no
 * path yet links to its publication.
 */
export const publicationPath = (
  basePath: string,
  locale: string,
  ...segments: (string | null | undefined)[]
): string => [`/${locale}${basePath}`, ...segments.filter(Boolean)].join('/')
