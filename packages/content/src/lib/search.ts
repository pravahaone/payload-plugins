// The client-safe part of search: what a hit is, how hits are grouped and
// the results page's view. The index and its queries are in `../search`.

export type SearchView = 'cards' | 'list'

export type SearchConfig = {
  view: SearchView
}

const SEARCH_CONFIG: SearchConfig = {
  // `cards` adds each hit's SEO description; a hit with none (a legal
  // document) is a title-only card, never left out.
  view: 'list',
}

/** Returns the search settings, which are fixed in the source. */
export const getSearchConfig = (): SearchConfig => SEARCH_CONFIG

/** One search hit as the palette and the search page render it. */
export type QuickSearchHit = {
  collection: string
  /** The collection's label as a message key: the hit's group heading. */
  label: string
  /** SEO description when the collection has a filled `meta` group. */
  description?: string
  id: number | string
  /** Already locale-prefixed and ready to navigate to. */
  href: string
  title: string
}

/** Returns hits grouped by label in arrival order. */
export const groupHits = (
  hits: readonly QuickSearchHit[],
): { items: QuickSearchHit[]; label: string }[] => {
  const groups: { items: QuickSearchHit[]; label: string }[] = []
  for (const hit of hits) {
    const group = groups.find((g) => g.label === hit.label)
    if (group) group.items.push(hit)
    else groups.push({ items: [hit], label: hit.label })
  }
  return groups
}
