import type { BasePayload, SanitizedConfig } from 'payload'

import { buildAlbumPath } from '../lib/build-album-path'
import { buildPagePath } from '../lib/build-page-path'
import { buildPostPath } from '../lib/build-post-path'
import { localizeHref } from '../lib/localize-href'
import type { EditorialRecordsConfig } from '../records/options'
import type { ContentSlugMap } from '../slugs'
import { getSearchableRegistrations, type SearchableEntry } from './registry'

/**
 * Returns the content plugin's searchable collections; low priority first.
 * A collection is searchable only when a plugin registers it, saying where
 * its documents live, so the palette never links to a 404.
 */
export const contentSearchable = (
  slugs: ContentSlugMap,
): readonly SearchableEntry[] => [
  {
    // A page's address is its stored path.
    addressField: 'path',
    collection: slugs.pages,
    // The home page is at `/{locale}`, never `/{locale}/home`: two addresses
    // for one page are duplicate content.
    href: (locales, path, locale) =>
      localizeHref(locales, buildPagePath({ path }) || '/', locale),
    label: 'content.search.groups.pages',
    priority: 10,
  },
  {
    // A post's address is its kind's segment and its slug, stored.
    addressField: 'path',
    collection: slugs.posts,
    href: (locales, path, locale) =>
      localizeHref(locales, buildPostPath({ path }), locale),
    label: 'content.search.groups.posts',
    priority: 20,
  },
  {
    collection: slugs.legalDocuments,
    href: (locales, slug, locale) =>
      localizeHref(locales, `/legal/${slug}`, locale),
    label: 'content.search.groups.legal',
    priority: 30,
  },
  {
    // Found by its title and description; its `access` value is on the row,
    // so an album is found only by a reader who passes it.
    collection: slugs.albums,
    href: (locales, slug, locale) =>
      localizeHref(locales, buildAlbumPath(slug), locale),
    label: 'content.search.groups.albums',
    priority: 40,
    toRow: (album) => ({
      access: typeof album.access === 'string' ? album.access : 'member',
      bodyText: typeof album.description === 'string' ? album.description : '',
    }),
  },
]

/**
 * Returns the biographies as searchable, each at its page, so search and
 * the sitemap list it; none where the site gives them no page. A biography
 * whose link leads to a page is left out, since that page is the one to
 * find.
 */
export const biographiesSearchable = ({
  biographyPath,
  slugMap,
}: Pick<
  EditorialRecordsConfig,
  'biographyPath' | 'slugMap'
>): readonly SearchableEntry[] =>
  biographyPath === false
    ? []
    : [
        {
          collection: slugMap.biographies,
          href: (locales, slug, locale) =>
            localizeHref(locales, `${biographyPath}/${slug}`, locale),
          label: 'content.search.groups.people',
          priority: 50,
          publicWhere: {
            or: [
              { 'link.type': { not_equals: 'page' } },
              { 'link.page': { exists: false } },
            ],
          },
          titleField: 'name',
          toRow: (person) => ({
            bodyText:
              typeof person.biography === 'string' ? person.biography : '',
          }),
        },
      ]

/**
 * Returns every searchable collection, in display order (by priority, then
 * registration order), so headings keep their order between keystrokes,
 * the same in the palette and `/search`.
 */
export const getSearchableEntries = (
  source: BasePayload | SanitizedConfig,
): readonly SearchableEntry[] =>
  [...getSearchableRegistrations(source)].sort(
    (a, b) => a.priority - b.priority,
  )

/** Returns the registration for one collection, or undefined. */
export const findSearchableEntry = (
  source: BasePayload | SanitizedConfig,
  collection: string,
): SearchableEntry | undefined =>
  getSearchableRegistrations(source).find(
    (entry) => entry.collection === collection,
  )

export { getSearchConfig, type QuickSearchHit } from '../lib/search'
