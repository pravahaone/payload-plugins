import { unstable_cache } from 'next/cache.js'

import type { DataFromGlobalSlug, GlobalSlug, Payload } from 'payload'

import { getGlobalAsVisitor } from '../globals/get-global-as-visitor'
import { getGlobalTag } from '../lib/get-global-tag'
import { CACHE_TTL_SECONDS } from './cache'

/**
 * Returns a reader of the app's globals, cached per slug, locale and depth
 * under the tag `global_<slug>`, so a save in the admin panel purges every
 * locale's entry at once. Generic over the slug, so a caller gets that
 * global's own type.
 */
export const createGlobals = (getPayload: () => Promise<Payload>) => {
  const getCachedGlobal = <T extends GlobalSlug>(
    slug: T,
    locale: string,
    depth = 0,
  ): (() => Promise<DataFromGlobalSlug<T>>) =>
    unstable_cache(
      async () => getGlobalAsVisitor(await getPayload(), slug, locale, depth),
      [slug, locale, String(depth)],
      {
        revalidate: CACHE_TTL_SECONDS,
        tags: [getGlobalTag(slug)],
      },
    )

  return { getCachedGlobal }
}
