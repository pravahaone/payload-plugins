import type { Payload } from 'payload'

import type { QuickSearchHit } from './config'
import { indexSearch } from './index-search'

/** The most words of a message that are looked up, the longest first. */
const MOST_WORDS = 6

/** The most pages offered. */
const MOST_PAGES = 3

/**
 * Returns the pages that may answer what a visitor is writing, from the
 * search index, read as a visitor (published only, no user):
 * the message's longest distinct words, four letters or more in any script,
 * are looked up one by one, and a page is ranked by how many of them it
 * matched, the first found first on a tie. A search on the whole sentence
 * would ask every word to match, and a question's words are rarely all on
 * the page that answers it. Nothing below three such words.
 */
export const suggestPages = async ({
  locale,
  payload,
  text,
}: {
  locale: string
  payload: Payload
  text: string
}): Promise<QuickSearchHit[]> => {
  const words = [
    ...new Set(
      (text.toLocaleLowerCase(locale).match(/[\p{L}\p{N}]{4,}/gu) ?? []).slice(
        0,
        60,
      ),
    ),
  ]
    .sort((a, b) => b.length - a.length)
    .slice(0, MOST_WORDS)
  if (words.length < 3) return []

  const found = await Promise.all(
    words.map((word) =>
      indexSearch({ limit: 5, locale, payload, query: word }),
    ),
  )
  const ranked = new Map<
    string,
    { hit: QuickSearchHit; order: number; score: number }
  >()
  let order = 0
  for (const hits of found) {
    for (const hit of hits) {
      const key = `${hit.collection}:${hit.id}`
      const seen = ranked.get(key)
      if (seen) seen.score += 1
      else ranked.set(key, { hit, order: order++, score: 1 })
    }
  }
  return [...ranked.values()]
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, MOST_PAGES)
    .map(({ hit }) => hit)
}
