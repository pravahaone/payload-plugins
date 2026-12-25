import type { Payload } from 'payload'

import type { OptionsSource } from '@pravahaone/shared/payload'

import { POST_KINDS } from './collections/posts/kinds'
import { getContentOptions } from './options'
import { resolveBiographyPath } from './records/options'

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

/** Returns the path biographies' pages are under, or `false`. */
export const getBiographyPath = (source: OptionsSource): false | string =>
  resolveBiographyPath(getContentOptions(source).records.biographyPath)

/** Returns the glossary page's path, or `false` where `glossary` is off. */
export const getGlossaryPath = (source: OptionsSource): false | string => {
  const { glossary } = getContentOptions(source)
  return glossary && glossary.path
}

/**
 * Returns `content` for a path the plugin's routes occupy, at any depth, so
 * `/posts/archive` cannot be built out of two pages.
 */
const ownPathOwner = (payload: Payload, path: string): string | undefined => {
  const candidate = `/${path
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '')}`
  const people = getBiographyPath(payload)
  const glossary = getGlossaryPath(payload)
  return CONTENT_PATHS.some(
    (own) => candidate === own || candidate.startsWith(`${own}/`),
  ) ||
    (glossary && candidate === glossary.toLowerCase()) ||
    (people && candidate.startsWith(`${people.toLowerCase()}/`))
    ? 'content'
    : undefined
}

/**
 * Returns the name of the plugin serving `path`, which a page or a redirect
 * may not take: `reservedPathOwner`'s answer, or the plugin's own paths
 * where the app passed none.
 */
export const getPathOwner = (
  payload: Payload,
  path: string,
): string | undefined => {
  const { reservedPathOwner } = getContentOptions(payload)
  return reservedPathOwner
    ? reservedPathOwner(payload.config, path)
    : ownPathOwner(payload, path)
}
