/** The site segment the module's pages live under. */
export const LOCATION_SEGMENT = 'locations'

/** The path of a location's page, without its locale, from the locale root: `/locations/<slug>`. */
export const locationSitePath = (slug: string): string =>
  `/${LOCATION_SEGMENT}/${slug}`

/**
 * The locale-prefixed path of a location's page, the same in both page
 * modes: in `tree` mode the page's slug under the hub is the location's,
 * so the address is where the page is, once an editor has made it.
 */
export const locationPath = (locale: string, slug: string): string =>
  `/${locale}${locationSitePath(slug)}`

/** The vCard's path beneath the page, in both modes. */
export const VCARD_SEGMENT = 'vcard'

/**
 * The site paths the module's pages occupy in `module` mode: everything
 * beneath `/locations`, leaving `/locations` itself to an editorial page.
 */
export const LOCATION_PATHS = [`/${LOCATION_SEGMENT}/*`] as const

/**
 * In `tree` mode the pages beneath `/locations` are editors' and the module
 * keeps only the contact card beneath each.
 */
export const LOCATION_TREE_PATHS = [
  `/${LOCATION_SEGMENT}/*/${VCARD_SEGMENT}`,
] as const
