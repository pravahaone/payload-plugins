import { api } from '@pravahaone/shared'

import type { QuickSearchHit } from '../lib/search'

/**
 * Fetches the quick-search endpoint's hits for `query`, in the page's
 * language. Throws on a refusal or a failed request; `signal` cancels it.
 */
export const quickSearch = async ({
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
export const pageSuggestions = async ({
  locale,
  signal,
  text,
}: {
  locale: string
  signal?: AbortSignal
  text: string
}): Promise<QuickSearchHit[]> => {
  const response = await fetch(
    `${api()}/form-suggestions?q=${encodeURIComponent(text)}&locale=${encodeURIComponent(locale)}`,
    { signal },
  )
  if (!response.ok) throw new Error('No suggestions this time.')
  const body = (await response.json()) as { pages?: QuickSearchHit[] }
  return body.pages ?? []
}
