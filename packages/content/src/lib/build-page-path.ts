/** The slug of the page served at the root path. */
export const HOME_SLUG = 'home'

/**
 * Returns a page's path without its locale: its stored path, which is its
 * parent's path and its own slug; the empty string for the home page, which
 * is the root. A page saved before it had a path is found by its slug.
 */
export const buildPagePath = (page: {
  path?: null | string
  slug?: null | string
}): string => {
  const path = page.path || page.slug
  return !path || path === HOME_SLUG ? '' : `/${path}`
}
