'use client'

import { useState } from 'react'
import { useDebouncedValue } from '@tanstack/react-pacer'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { fetchPaletteResults } from '../../api/search'
import type { QuickSearchHit } from '../../lib/search'

/** How long typing pauses before the query is sent. */
const PAUSE_MS = 200

/** The shortest query the endpoint answers. */
const SHORTEST = 2

/** What a palette shows while a query runs and after. */
export type QuickSearch = {
  /** Whether the last request failed; a cancelled one is not a failure. */
  failed: boolean
  hits: QuickSearchHit[]
  isPending: boolean
  query: string
  /** Search for what is typed. */
  search: (query: string) => void
}

/**
 * Returns the quick-search endpoint's hits for what is typed, in the page's
 * language, once typing pauses. A newer query cancels the request before
 * it, so an old answer never replaces a newer one, and the last hits stay
 * while the next are fetched. Below two characters no request is made.
 */
export const useQuickSearch = ({
  locale,
  path = '/api/quick-search',
}: {
  locale: string
  /** Where the endpoint is mounted; the plugin's path by default. */
  path?: string
}): QuickSearch => {
  const [query, setQuery] = useState('')
  const typed = query.trim()
  const [paused] = useDebouncedValue(typed, { wait: PAUSE_MS })
  const short = typed.length < SHORTEST
  const { data, isError, isFetching } = useQuery({
    enabled: paused.length >= SHORTEST,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      fetchPaletteResults({ locale, path, query: paused, signal }),
    queryKey: ['/quick-search', path, locale, paused],
    retry: false,
  })

  return {
    failed: !short && isError,
    hits: short || isError ? [] : (data ?? []),
    isPending: !short && (isFetching || typed !== paused),
    query,
    search: setQuery,
  }
}
