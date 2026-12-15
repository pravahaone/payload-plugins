/** The index of every post; a kind's index is `/<segment>`. */
export const POSTS_INDEX = '/posts'

/**
 * Returns a post's path without its locale: its stored path (its kind's
 * segment and its slug) with the leading slash; for a post saved before it
 * had a path, its slug under `POSTS_INDEX`.
 */
export const buildPostPath = (post: {
  path?: null | string
  slug?: null | string
}): string =>
  post.path ? `/${post.path}` : post.slug ? `${POSTS_INDEX}/${post.slug}` : ''
