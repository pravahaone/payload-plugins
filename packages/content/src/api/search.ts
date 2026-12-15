import { getApiRoute } from '@pravahaone/shared'

import { getSuggestionWords } from '../lib/get-suggestion-words'
import type { QuickSearchHit } from '../lib/search'

/**
 * Fetches the quick-search endpoint's hits for `query`, in the page's
 * language. Throws on a refusal or a failed request; `signal` cancels it.
 */
export const fetchPaletteResults = async ({
  locale,
  path = '/api/quick-search',
  query,
  signal,
}: {
  locale: string
  /** Where the endpoint is mounted; the plugin's path by default. */
  path?: string
  query: string
  signal?: AbortSignal
}): Promise<QuickSearchHit[]> => {
  const response = await fetch(
    `${path}?q=${encodeURIComponent(query)}&locale=${encodeURIComponent(locale)}`,
    { signal },
  )
  if (!response.ok) throw new Error(String(response.status))
  return ((await response.json()) as { hits: QuickSearchHit[] }).hits
}

/**
 * Fetches the pages that may answer `text` (`/api/form-suggestions`), in
 * the page's language. Throws on a refusal or a failed request; `signal`
 * cancels it.
 */
export const fetchPageSuggestions = async ({
  locale,
  signal,
  text,
}: {
  locale: string
  signal?: AbortSignal
  text: string
}): Promise<QuickSearchHit[]> => {
  // Only the words looked up go into the address, which logs and caches keep.
  const words = getSuggestionWords(text, locale)
  if (words.length < 3) return []
  const response = await fetch(
    `${getApiRoute()}/form-suggestions?q=${encodeURIComponent(words.join(' '))}&locale=${encodeURIComponent(locale)}`,
    { signal },
  )
  if (!response.ok) throw new Error('No suggestions this time.')
  const body = (await response.json()) as { pages?: QuickSearchHit[] }
  return body.pages ?? []
}
