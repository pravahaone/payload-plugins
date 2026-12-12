import type { PaginatedDocs, Payload } from 'payload'

import { defaultLocaleOf } from '@pravahaone/shared/payload'

import { entryTree, flattenTree, type EntryNode } from '../lib/tree'
import {
  ENTRIES_SLUG,
  FILES_SLUG,
  PUBLICATIONS_SLUG,
  SERIES_SLUG,
} from '../slugs'
import type {
  Publication,
  PublicationEntry,
  PublicationFile,
  Series,
} from '../types'

/**
 * What every reader is given: the locale, Payload and the request's user.
 * A reader runs as that user with access enforced and reads published
 * versions only, so a page shows exactly what the user may read.
 */
export type ReaderContext = {
  locale: string
  payload: Payload
  user: Parameters<Payload['find']>[0]['user']
}

export const readerArgs = ({ locale, payload, user }: ReaderContext) => ({
  draft: false,
  fallbackLocale: defaultLocaleOf(payload) as never,
  locale: locale as never,
  overrideAccess: false,
  user,
})

/**
 * Returns one page of the publications the user may read, newest first,
 * with Payload's paging facts (`page`, `totalPages`, `totalDocs`). A page
 * holds 12 unless `limit` says otherwise; a page past the last has no
 * `docs`.
 */
export const readPublications = async (
  context: ReaderContext,
  {
    kind,
    limit = 12,
    page = 1,
  }: { kind?: Publication['kind']; limit?: number; page?: number } = {},
): Promise<PaginatedDocs<Publication>> => {
  const { payload } = context
  const result = await payload.find({
    collection: PUBLICATIONS_SLUG,
    ...readerArgs(context),
    depth: 1,
    limit,
    page,
    sort: '-publishedOn',
    where: kind ? { kind: { equals: kind } } : {},
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  return result as PaginatedDocs<Publication>
}

/** One publication by slug, or nothing when there is none the user may read. */
export const readPublication = async (
  context: ReaderContext,
  slug: string,
): Promise<null | Publication> => {
  const result = await context.payload.findOne({
    collection: PUBLICATIONS_SLUG,
    ...readerArgs(context),
    depth: 1,
    where: { slug: { equals: slug } },
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  return result as Publication | null
}

/** The contents tree of a publication: its published entries the user may read. */
export const readEntries = async (
  context: ReaderContext,
  publicationId: number | string,
): Promise<EntryNode[]> => {
  const result = await context.payload.find({
    collection: ENTRIES_SLUG,
    ...readerArgs(context),
    depth: 0,
    limit: 0,
    pagination: false,
    select: {
      parent: true,
      path: true,
      series: true,
      slug: true,
      standfirst: true,
      title: true,
    } as never,
    // Two siblings can share a key: the older first, the same every time.
    sort: ['_order', 'createdAt'],
    where: { publication: { equals: publicationId } },
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  return entryTree(result.docs)
}

/** One entry by its path within the publication. */
export const readEntry = async (
  context: ReaderContext,
  publicationId: number | string,
  path: string,
): Promise<null | PublicationEntry> => {
  const result = await context.payload.findOne({
    collection: ENTRIES_SLUG,
    ...readerArgs(context),
    depth: 1,
    where: {
      and: [
        { publication: { equals: publicationId } },
        { path: { equals: path } },
      ],
    },
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  return result as PublicationEntry | null
}

/** The entries before and after `path` in reading order, when there are any. */
export const neighbors = (
  tree: readonly EntryNode[],
  path: string,
): { next?: PublicationEntry; previous?: PublicationEntry } => {
  const flat = flattenTree(tree).map((item) => item.entry)
  const index = flat.findIndex((entry) => entry.path === path)
  if (index < 0) return {}
  return { next: flat[index + 1], previous: flat[index - 1] }
}

/** The ancestors of an entry, root first, from the contents tree. */
export const ancestors = (
  tree: readonly EntryNode[],
  path: string,
): PublicationEntry[] => {
  const find = (
    nodes: readonly EntryNode[],
    trail: PublicationEntry[],
  ): PublicationEntry[] | null => {
    for (const node of nodes) {
      if (node.entry.path === path) return trail
      const found = find(node.children, [...trail, node.entry])
      if (found) return found
    }
    return null
  }
  return find(tree, []) ?? []
}

/**
 * The file offered as the download: a digitized publication's original, or
 * the generated ePub in the reader's language, else in the site's default
 * language. Nothing while that ePub was built from entries read before the
 * last change, so a reader is never handed a book that lags the site, and
 * nothing the user may not read.
 */
export const readDownload = async (
  context: ReaderContext,
  publication: Publication,
): Promise<null | PublicationFile> => {
  const { payload } = context
  if (publication.provenance === 'digitized') {
    const original = publication.original
    if (!original) return null
    if (typeof original === 'object') return original
    const result = await payload.findOne({
      collection: FILES_SLUG,
      depth: 0,
      overrideAccess: false,
      user: context.user,
      where: { id: { equals: original } },
    })
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    return result as PublicationFile | null
  }
  const fallback = defaultLocaleOf(payload)
  const result = await payload.find({
    collection: FILES_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: false,
    pagination: false,
    // Newest first: while a book is rebuilt, its language has two files.
    sort: '-createdAt',
    user: context.user,
    where: {
      and: [
        { publication: { equals: publication.id } },
        { kind: { equals: 'epub' } },
        { locale: { in: [context.locale, fallback] } },
      ],
    },
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  const files = result.docs as PublicationFile[]
  const file =
    files.find((each) => each.locale === context.locale) ??
    files.find((each) => each.locale === fallback)
  // Withheld while it was built from entries read before the last change.
  const current =
    file &&
    (!publication.epubChangedAt ||
      (file.builtFrom &&
        Date.parse(file.builtFrom) > Date.parse(publication.epubChangedAt)))
  return current ? file : null
}

/** One series by slug, or nothing when there is none. */
export const readSeries = async (
  context: ReaderContext,
  slug: string,
): Promise<null | Series> => {
  const result = await context.payload.findOne({
    collection: SERIES_SLUG,
    ...readerArgs(context),
    depth: 0,
    where: { slug: { equals: slug } },
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  return result as null | Series
}

/** The other parts of an entry's series, in part order, that the user may read. */
export const readSeriesParts = async (
  context: ReaderContext,
  seriesId: number | string,
): Promise<(PublicationEntry & { publication: Publication })[]> => {
  const result = await context.payload.find({
    collection: ENTRIES_SLUG,
    ...readerArgs(context),
    depth: 1,
    limit: 0,
    pagination: false,
    sort: 'part',
    where: { series: { equals: seriesId } },
  })
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  return (result.docs as PublicationEntry[]).filter(
    (entry): entry is PublicationEntry & { publication: Publication } =>
      typeof entry.publication === 'object',
  )
}
