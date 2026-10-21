import type { BasePayload, SanitizedConfig } from 'payload'

import { albumPath } from '../lib/album-path'
import { localizeHref } from '../lib/localize-href'
import { pagePath } from '../lib/page-path'
import { postPath } from '../lib/post-path'
import type { ContentSlugs } from '../slugs'
import { searchableOf, type SearchableEntry } from './registry'

/**
 * Returns the content plugin's searchable collections; low priority first.
 * A collection is searchable only when a plugin registers it, saying where
 * its documents live, so the palette never links to a 404.
 */
export const contentSearchable = (
  slugs: ContentSlugs,
): readonly SearchableEntry[] => [
  {
    // A page's address is its stored path.
    addressField: 'path',
    collection: slugs.pages,
    // The home page is at `/{locale}`, never `/{locale}/home`: two addresses
    // for one page are duplicate content.
    href: (locales, path, locale) =>
      localizeHref(locales, pagePath({ path }) || '/', locale),
    label: 'content.search.groups.pages',
    priority: 10,
  },
  {
    // A post's address is its kind's segment and its slug, stored.
    addressField: 'path',
    collection: slugs.posts,
    href: (locales, path, locale) =>
      localizeHref(locales, postPath({ path }), locale),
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
      localizeHref(locales, albumPath(slug), locale),
    label: 'content.search.groups.albums',
    priority: 40,
    toRow: (album) => ({
      access: typeof album.access === 'string' ? album.access : 'member',
      bodyText: typeof album.description === 'string' ? album.description : '',
    }),
  },
]

/**
 * Every searchable collection of the site, in display order (by
 * priority, then registration order). The order is fixed so headings do not
 * reshuffle between keystrokes, and shared between the palette and `/search`.
 */
export const searchableEntries = (
  source: BasePayload | SanitizedConfig,
): readonly SearchableEntry[] =>
  [...searchableOf(source)].sort((a, b) => a.priority - b.priority)

/** The registration for one collection, or undefined when it is not searchable. */
export const searchableEntry = (
  source: BasePayload | SanitizedConfig,
  collection: string,
): SearchableEntry | undefined =>
  searchableOf(source).find((entry) => entry.collection === collection)

export { searchConfig, type QuickSearchHit } from '../lib/search'
