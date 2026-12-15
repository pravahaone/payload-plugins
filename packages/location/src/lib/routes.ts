/** The path segment the plugin's pages live under. */
export const LOCATION_SEGMENT = 'locations'

/**
 * Returns the path of a location's page without its locale:
 * `/locations/<slug>`.
 */
export const buildLocationSitePath = (slug: string): string =>
  `/${LOCATION_SEGMENT}/${slug}`

/**
 * Returns the locale-prefixed path of a location's page, whatever `pages` is:
 * with `'tree'`, the slug of the page under the `/locations` page is the
 * location's, so the path is where the page is, once an editor has made it.
 */
export const buildLocationPath = (locale: string, slug: string): string =>
  `/${locale}${buildLocationSitePath(slug)}`

/**
 * The path segment of a location's vCard beneath its page, whatever `pages`
 * is.
 */
export const VCARD_SEGMENT = 'vcard'

/**
 * The paths the plugin's pages occupy when `pages` is `'module'`: everything
 * beneath `/locations`, leaving `/locations` itself to an editor's page.
 */
export const LOCATION_PATHS = [`/${LOCATION_SEGMENT}/*`] as const

/**
 * The paths the plugin occupies when `pages` is `'tree'`: only the vCard
 * beneath each location's page, since the pages are editors'.
 */
export const LOCATION_TREE_PATHS = [
  `/${LOCATION_SEGMENT}/*/${VCARD_SEGMENT}`,
] as const
