import type { Endpoint } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { suggestPages } from '../search/suggest-pages'

/** A length cap on what is read of the message. */
const MAX_TEXT = 600

/**
 * The `GET /api/form-suggestions?q=…&locale=…` endpoint: the pages that may
 * answer what a visitor is writing in a form that offers them
 * (`suggestPages`). As with `/quick-search`, the results do not depend on
 * who asks, so they are cached publicly; the words are read and not kept.
 */
export const formSuggestionsEndpoint: Endpoint = {
  handler: async (req) => {
    const params = req.searchParams
    const text = (params.get('q') ?? '').slice(0, MAX_TEXT)
    const rawLocale = params.get('locale')
    const locale = isSiteLocale(req.payload, rawLocale)
      ? rawLocale
      : getDefaultLocale(req.payload)
    const pages = await suggestPages({ locale, payload: req.payload, text })
    // answer: the pages' titles and paths, as suggestPages projects them
    return Response.json(
      { pages },
      {
        headers: {
          'Cache-Control':
            'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
        },
      },
    )
  },
  method: 'get',
  path: '/form-suggestions',
}
