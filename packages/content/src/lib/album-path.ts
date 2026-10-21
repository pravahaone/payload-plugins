/** The path segment the albums are under: `/albums` and `/albums/<slug>`. */
const ALBUMS_SEGMENT = 'albums'

/** Returns an album's path without its locale: `/albums/<slug>`. */
export const albumPath = (slug: string): string =>
  `/${ALBUMS_SEGMENT}/${encodeURIComponent(slug)}`
