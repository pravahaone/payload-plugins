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

/**
 * The segment a series page takes under `basePath`: `<basePath>/series/<slug>`.
 * No publication may take it as its slug.
 */
export const SERIES_SEGMENT = 'series'

/**
 * The segment the further pages of the publications list take under
 * `basePath`: `<basePath>/page/<n>`. No publication may take it as its slug.
 */
export const PAGE_SEGMENT = 'page'
