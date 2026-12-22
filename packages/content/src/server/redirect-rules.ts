import { unstable_cache } from 'next/cache.js'

import type { DataFromCollectionSlug, Payload } from 'payload'

import { REDIRECTS_SLUG } from '../redirects/rules'
import { CACHE_TTL_SECONDS } from './cache'

/**
 * A rule as the redirects plugin's collection stores it. Exported so the
 * declaration of `createContentServer`, which is inferred, can name it.
 */
export type Redirect = DataFromCollectionSlug<'redirects'>

/** Returns a reader of the active redirect rules, cached under their slug. */
export const createRedirectRules = (getPayload: () => Promise<Payload>) => {
  const getRedirects = async (depth = 1): Promise<Redirect[]> => {
    const payload = await getPayload()
    const { docs } = await payload.find({
      collection: REDIRECTS_SLUG,
      depth,
      limit: 0,
      pagination: false,
      where: { active: { equals: true } },
      overrideAccess: true,
    })
    return docs as Redirect[]
  }

  const getCachedRedirects = () =>
    unstable_cache(getRedirects, [REDIRECTS_SLUG], {
      revalidate: CACHE_TTL_SECONDS,
      tags: [REDIRECTS_SLUG],
    })

  return { getCachedRedirects }
}
