import type { Payload, TypedLocale, Where } from 'payload'

import { getSiteLocaleCodes } from '@pravahaone/shared/payload'

import {
  getSearchableEntries,
  findSearchableEntry,
  type QuickSearchHit,
} from './searchable-entries'

// A query under two characters matches everything; the cap is the endpoint's.
const MIN_QUERY = 2
const MAX_QUERY = 80

/**
 * Returns the constraint for the index rows a query matches in the locale
 * it is asked in: a row is in a locale only with its own title there, so a
 * locale a document left keeps no words to be found by.
 */
const matching = (q: string): Where => ({
  and: [
    { title: { exists: true } },
    {
      or: [
        { title: { like: q } },
        { bodyText: { like: q } },
        { 'meta.description': { like: q } },
        { authorNames: { like: q } },
        // No `slug`: its match is a title match or noise ("about-us" for "us").
      ],
    },
  ],
})

/**
 * Returns an index row's registration, path and title; null for a
 * collection no longer searchable or a row without a path.
 */
const getLink = (payload: Payload, found: unknown, locale: string) => {
  const row = found as { doc?: { relationTo?: unknown }; slug?: unknown }
  const relationTo = row.doc?.relationTo
  const entry =
    typeof relationTo === 'string'
      ? findSearchableEntry(payload, relationTo)
      : undefined
  const slug = typeof row.slug === 'string' ? row.slug : null
  if (!entry || !slug) return null
  const href = entry.href(getSiteLocaleCodes(payload), slug, locale)
  return href ? { entry, href, slug } : null
}

/**
 * Searches the search index, for `/search`: title, body text, description
 * and author names in one query, ordered by `priority`. A document is found
 * once its sync hook has run, and a newly indexed collection's existing
 * documents after a reindex.
 */
export const getSearchResults = async ({
  limit = 24,
  locale,
  payload,
  query,
}: {
  limit?: number
  locale: string
  payload: Payload
  query: string
}): Promise<QuickSearchHit[]> => {
  const q = (query ?? '').trim().slice(0, MAX_QUERY)

  if (q.length < MIN_QUERY) {
    return []
  }

  const where = matching(q)

  const result = await payload.find({
    collection: 'search',
    depth: 0,
    // Never the default language's words under another language's address.
    fallbackLocale: false,
    limit,
    pagination: false,
    // An app's generated locale union is narrower than `string`.
    locale: locale as TypedLocale,
    // Access on and no user, as in `getPaletteResults`: a second guard
    // behind the index holding no drafts.
    overrideAccess: false,
    // A low priority ranks first; `title` keeps equal priorities in a stable
    // order between requests.
    sort: ['priority', 'title'],
    where,
  })

  return result.docs.flatMap((row): QuickSearchHit[] => {
    // A row whose collection is no longer searchable, until a reindex, or
    // that has no address is dropped, never shown as a dead result.
    const link = getLink(payload, row, locale)
    if (!link) return []
    return [
      {
        collection: link.entry.collection,
        description: row.meta?.description ?? undefined,
        href: link.href,
        id: row.id,
        label: link.entry.label,
        title: row.meta?.title || row.title || link.slug,
      },
    ]
  })
}

/**
 * Searches the index for the command palette: a title or an address that
 * holds the query, in the language asked with no fallback, once per
 * registered collection so one prolific collection cannot crowd out the
 * rest, ordered by title within each; `limit` is per collection.
 */
export const getPaletteResults = async ({
  limit = 5,
  locale,
  payload,
  query,
}: {
  limit?: number
  locale: string
  payload: Payload
  query: string
}): Promise<QuickSearchHit[]> => {
  const q = (query ?? '').trim().slice(0, MAX_QUERY)
  if (q.length < MIN_QUERY) return []

  // The Local API groups nothing and refuses `in` on `doc.relationTo`.
  const results = await Promise.all(
    getSearchableEntries(payload).map(({ collection }) =>
      payload.find({
        collection: 'search',
        depth: 0,
        fallbackLocale: false,
        limit,
        pagination: false,
        locale: locale as TypedLocale,
        overrideAccess: false,
        sort: ['priority', 'title'],
        where: {
          and: [
            { 'doc.relationTo': { equals: collection } },
            { title: { exists: true } },
            // The address is the whole path, so any of its segments matches.
            { or: [{ title: { like: q } }, { slug: { like: q } }] },
          ],
        },
      }),
    ),
  )

  return results.flatMap((result) =>
    result.docs.flatMap((row): QuickSearchHit[] => {
      const link = getLink(payload, row, locale)
      if (!link || typeof row.title !== 'string') return []
      return [
        {
          collection: link.entry.collection,
          href: link.href,
          id: row.doc.value as number | string,
          label: link.entry.label,
          title: row.title,
        },
      ]
    }),
  )
}

/**
 * Counts the documents a query finds in one locale, for the results page to
 * show the default locale's count beside a search in another. The same
 * floor, cap and access as `getSearchResults`.
 */
export const countSearchResults = async ({
  locale,
  payload,
  query,
}: {
  locale: string
  payload: Payload
  query: string
}): Promise<number> => {
  const q = (query ?? '').trim().slice(0, MAX_QUERY)
  if (q.length < MIN_QUERY) return 0
  const { totalDocs } = await payload.count({
    collection: 'search',
    locale: locale as TypedLocale,
    overrideAccess: false,
    where: matching(q),
  })
  return totalDocs
}
