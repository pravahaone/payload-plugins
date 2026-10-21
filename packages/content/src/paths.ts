import type { Payload } from 'payload'

import { POST_KINDS } from './collections/posts/kinds'
import { contentOptions } from './options'

/**
 * The paths the plugin's routes occupy; the app mounts a page at each. Each
 * post kind's section is the plugin's too: its index and every post beneath
 * it; `/posts` is the index of every post.
 */
export const CONTENT_PATHS: readonly string[] = [
  '/albums',
  '/feeds',
  '/legal',
  '/posts',
  '/search',
  ...POST_KINDS.map((kind) => `/${kind.segment}`),
]

/**
 * Returns `content` for a path the plugin's routes occupy, at any depth, so
 * `/posts/archive` cannot be built out of two pages.
 */
const ownPathOwner = (path: string): string | undefined => {
  const candidate = `/${path
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '')}`
  return CONTENT_PATHS.some(
    (own) => candidate === own || candidate.startsWith(`${own}/`),
  )
    ? 'content'
    : undefined
}

/**
 * Returns the name of the plugin serving `path`, which a page or a redirect
 * may not take: `reservedPathOwner`'s answer, or the plugin's own paths
 * where the app passed none.
 */
export const reservedPathOwnerOf = (
  payload: Payload,
  path: string,
): string | undefined => {
  const { reservedPathOwner } = contentOptions(payload)
  return reservedPathOwner
    ? reservedPathOwner(payload.config, path)
    : ownPathOwner(path)
}
