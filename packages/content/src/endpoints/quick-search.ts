import type { Endpoint } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { getPaletteResults } from '../search/get-search-results'

const MAX_QUERY = 80

/**
 * The `GET /api/quick-search?q=…&locale=…` endpoint: the command palette's
 * results, on the config as they span collections. The index is read with
 * no user, so every visitor gets the same public hits for a `(q, locale)`,
 * which the shared cache below relies on. There is no rate limit: the
 * query is capped, the answer small and cached. A limiter belongs at the
 * edge or in memory, not on `payload.kv`, which has no expiry or atomic
 * increment.
 */
export const quickSearchEndpoint: Endpoint = {
  handler: async (req) => {
    const params = req.searchParams

    const query = (params.get('q') ?? '').slice(0, MAX_QUERY)

    // An unknown locale is not an error to `payload.find`, so it is checked.
    const rawLocale = params.get('locale')
    const locale = isSiteLocale(req.payload, rawLocale)
      ? rawLocale
      : getDefaultLocale(req.payload)

    const hits = await getPaletteResults({
      locale,
      payload: req.payload,
      query,
    })

    // answer: the hits' titles and paths, as getPaletteResults projects them
    return Response.json(
      { hits },
      {
        headers: {
          // A minute's lag for new content, so keystrokes share cached answers.
          'Cache-Control':
            'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
        },
      },
    )
  },
  method: 'get',
  path: '/quick-search',
}
