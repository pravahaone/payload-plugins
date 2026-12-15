/**
 * Builds the path of a publication in `locale`, or of an entry beneath it:
 * the plugin's `basePath` (`getPublicationOptions(payload).basePath`), then
 * each segment. A missing segment is left out, so an entry with no path yet
 * links to its publication.
 */
export const buildPublicationPath = (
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
