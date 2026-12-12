import type {
  ListableEntry,
  SearchableEntry,
} from '@pravahaone/payload-content/registries'

import { ENTRIES_SLUG, PUBLICATIONS_SLUG } from './slugs'

/** Returns an untyped field's value where it is a string, else `fallback`. */
const textOr = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value : fallback

const idOrSlug = (value: unknown): string =>
  value && typeof value === 'object'
    ? textOr((value as { slug?: unknown }).slug, '')
    : ''

/** Prefixes `path` with `/{locale}` unless it already names a locale. */
const localized = (locales: readonly string[], path: string, locale: string) =>
  locales.includes(path.split('/')[1] ?? '') ? path : `/${locale}${path}`

/**
 * Returns the search entries of the plugin's collections: publications by
 * their slug, and entries by `<publication slug>/<path>`, each linked
 * beneath `basePath`. Every result carries the `access` value, so a
 * publication is found only by a reader who may open it.
 */
export const publicationSearchable = (
  basePath: string,
): readonly SearchableEntry[] => [
  {
    collection: PUBLICATIONS_SLUG,
    href: (locales, slug, locale) =>
      localized(locales, `${basePath}/${slug}`, locale),
    label: 'publication.search.group',
    priority: 25,
    toRow: (document) => ({ access: textOr(document.access, 'public') }),
  },
  {
    collection: ENTRIES_SLUG,
    href: (locales, slug, locale) =>
      localized(locales, `${basePath}/${slug}`, locale),
    label: 'publication.search.group',
    priority: 26,
    // An entry of a publication that is not published has no `access` value.
    publicWhere: { access: { exists: true } },
    toRow: (document) => ({
      access: textOr(document.access, 'public'),
      slug: `${idOrSlug(document.publication)}/${textOr(document.path, '')}`,
    }),
  },
]

/**
 * Returns the listing entry of the `publications` collection, for the
 * listing block and the feeds. Publications are read with the visitor's
 * access, so one is never listed to someone who may not open it.
 */
export const publicationListable = (
  basePath: string,
): readonly ListableEntry[] => [
  {
    collection: PUBLICATIONS_SLUG,
    fields: {
      date: 'publishedOn',
      image: 'cover',
      summary: 'summary',
      title: 'title',
    },
    feed: { page: basePath, segment: 'publications' },
    href: (locales, slug, locale) =>
      localized(locales, `${basePath}/${slug}`, locale),
    label: 'publication.listing.group',
    sort: '-publishedOn',
  },
]
