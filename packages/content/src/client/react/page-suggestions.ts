'use client'

import { useState } from 'react'
import { useDebouncedValue } from '@tanstack/react-pacer'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { fetchPageSuggestions } from '../../api/search'
import type { QuickSearchHit } from '../../lib/search'

/** How long a visitor pauses before what they wrote is looked up. */
const PAUSE_MS = 700

/** The shortest text worth looking up. */
const SHORTEST = 12

/**
 * Returns the pages that may answer what a visitor is writing, looked up
 * once they pause (`/api/form-suggestions`), in the page's language.
 * Nothing while `enabled` is false, and nothing kept of what was written;
 * a failed lookup keeps the last pages and shows no error.
 */
export const usePageSuggestions = ({
  enabled,
  locale,
  text,
}: {
  enabled: boolean
  locale: string
  text: string
}): QuickSearchHit[] => {
  const [paused] = useDebouncedValue(text, { wait: PAUSE_MS })
  const { data } = useQuery({
    enabled: enabled && paused.trim().length >= SHORTEST,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      fetchPageSuggestions({ locale, signal, text: paused }),
    queryKey: ['/form-suggestions', locale, paused],
    retry: false,
  })
  // The last pages that came back stay through a failed lookup.
  const [kept, setKept] = useState<QuickSearchHit[]>([])
  if (data && data !== kept) setKept(data)
  return enabled ? kept : []
}
