import type { PaginatedDocs, Payload } from 'payload'

import { getDefaultLocale } from '@pravahaone/shared/payload'

import { buildEntryTree, flattenTree, type EntryNode } from '../lib/tree'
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

export const buildReaderArgs = ({ locale, user }: ReaderContext) => ({
  draft: false,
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
export const getPublications = async (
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
    ...buildReaderArgs(context),
    depth: 1,
    limit,
    page,
    sort: '-publishedOn',
    where: kind ? { kind: { equals: kind } } : {},
  })
  // Cast to the plugin's type: an app with no generated types gets the
  // fallback rather than Payload's untyped document.
  return result as PaginatedDocs<Publication>
}

/** Returns a publication by slug, or null where the user may read none. */
export const getPublication = async (
  context: ReaderContext,
  slug: string,
): Promise<null | Publication> => {
  const result = await context.payload.findOne({
    collection: PUBLICATIONS_SLUG,
    ...buildReaderArgs(context),
    depth: 1,
    where: { slug: { equals: slug } },
  })
  return result as Publication | null
}

/**
 * Returns the contents tree of a publication: its published entries the
 * user may read.
 */
export const getEntries = async (
  context: ReaderContext,
  publicationId: number | string,
): Promise<EntryNode[]> => {
  const result = await context.payload.find({
    collection: ENTRIES_SLUG,
    ...buildReaderArgs(context),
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
  return buildEntryTree(result.docs)
}

/** Returns an entry by its path within the publication, or null. */
export const getEntry = async (
  context: ReaderContext,
  publicationId: number | string,
  path: string,
): Promise<null | PublicationEntry> => {
  const result = await context.payload.findOne({
    collection: ENTRIES_SLUG,
    ...buildReaderArgs(context),
    depth: 1,
    where: {
      and: [
        { publication: { equals: publicationId } },
        { path: { equals: path } },
      ],
    },
  })
  return result as PublicationEntry | null
}

/**
 * Returns the entries before and after `path` in reading order, where there
 * are any.
 */
export const getNeighborEntries = (
  tree: readonly EntryNode[],
  path: string,
): { next?: PublicationEntry; previous?: PublicationEntry } => {
  const flat = flattenTree(tree).map((item) => item.entry)
  const index = flat.findIndex((entry) => entry.path === path)
  if (index < 0) return {}
  return { next: flat[index + 1], previous: flat[index - 1] }
}

/** Returns the ancestors of the entry at `path`, root first. */
export const getAncestorEntries = (
  tree: readonly EntryNode[],
  path: string,
): PublicationEntry[] => {
  const findEntryTrail = (
    nodes: readonly EntryNode[],
    trail: PublicationEntry[],
  ): PublicationEntry[] | null => {
    for (const node of nodes) {
      if (node.entry.path === path) return trail
      const found = findEntryTrail(node.children, [...trail, node.entry])
      if (found) return found
    }
    return null
  }
  return findEntryTrail(tree, []) ?? []
}

/**
 * Returns the file offered as the download: a digitized publication's
 * original, or the generated ePub in the reader's locale, else in the
 * default locale. Null while that ePub was built from entries read before
 * the last change, and for a file the user may not read.
 */
export const getDownload = async (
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
    return result as PublicationFile | null
  }
  const fallback = getDefaultLocale(payload)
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
  const files = result.docs as PublicationFile[]
  const file =
    files.find((each) => each.locale === context.locale) ??
    files.find((each) => each.locale === fallback)
  const current =
    file &&
    (!publication.epubChangedAt ||
      (file.builtFrom &&
        Date.parse(file.builtFrom) > Date.parse(publication.epubChangedAt)))
  return current ? file : null
}

/** Returns a series by slug, or null. */
export const getSeries = async (
  context: ReaderContext,
  slug: string,
): Promise<null | Series> => {
  const result = await context.payload.findOne({
    collection: SERIES_SLUG,
    ...buildReaderArgs(context),
    depth: 0,
    where: { slug: { equals: slug } },
  })
  return result as null | Series
}

/**
 * Returns the entries of a series the user may read, in part order, each
 * with its publication.
 */
export const getSeriesParts = async (
  context: ReaderContext,
  seriesId: number | string,
): Promise<(PublicationEntry & { publication: Publication })[]> => {
  const result = await context.payload.find({
    collection: ENTRIES_SLUG,
    ...buildReaderArgs(context),
    depth: 1,
    limit: 0,
    pagination: false,
    sort: 'part',
    where: { series: { equals: seriesId } },
  })
  return (result.docs as PublicationEntry[]).filter(
    (entry): entry is PublicationEntry & { publication: Publication } =>
      typeof entry.publication === 'object',
  )
}

/**
 * Returns whether any of the given publications has a file to download
 * that the user may read: a digitized publication's original, or a
 * generated ePub in the reader's locale or the default locale. The
 * publications are read with their uploads, as `getPublications` reads
 * them. An ePub being built again counts, since its page says so.
 */
export const hasDownloads = async (
  context: ReaderContext,
  publications: readonly Publication[],
): Promise<boolean> => {
  const { payload } = context
  const digitized = publications.filter(
    ({ provenance }) => provenance === 'digitized',
  )
  // An original the user may not read stays an id.
  if (
    digitized.some(({ original }) => original && typeof original === 'object')
  )
    return true
  const generated = publications.filter(
    ({ provenance }) => provenance !== 'digitized',
  )
  if (generated.length === 0) return false
  const { totalDocs } = await payload.count({
    collection: FILES_SLUG,
    overrideAccess: false,
    user: context.user,
    where: {
      and: [
        { publication: { in: generated.map(({ id }) => id) } },
        { kind: { equals: 'epub' } },
        { locale: { in: [context.locale, getDefaultLocale(payload)] } },
      ],
    },
  })
  return totalDocs > 0
}
