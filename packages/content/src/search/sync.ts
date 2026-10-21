import { isolateObjectProperty } from 'payload'
import type {
  CollectionAfterChangeHook,
  CollectionSlug,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { beforeSyncWithSearch } from './before-sync'
import { searchableOf, type SearchableEntry } from './registry'

/** The index collection's slug: the search plugin's own, kept by content. */
export const SEARCH_SLUG = 'search'

/** A row of the index, as the sync reads it back. */
type IndexRow = {
  id: number | string
  priority?: null | number
  title?: unknown
}

/** One language's value of a field read with `locale: 'all'`; a field not localized is one value in all. */
const inLanguage = (value: unknown, code: string | undefined): unknown =>
  code && value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)[code]
    : value

const hasWords = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().length > 0

/**
 * The languages a document is indexed in: those it is published in (for a
 * collection that does not publish, those its registration's `publicWhere`
 * holds in), each with a title of its own. The title is read with no
 * fallback: where it is not required, "Publish all locales" marks a
 * language published that holds no words. Status and title come from one
 * read of every language.
 */
const languagesOf = async (
  entry: SearchableEntry,
  id: number | string,
  codes: readonly (string | undefined)[],
  req: PayloadRequest,
): Promise<(string | undefined)[]> => {
  const { payload } = req
  const collection = entry.collection as CollectionSlug
  const titleField = entry.titleField ?? 'title'
  const publishes = Boolean(
    payload.collections[collection]?.config.versions?.drafts,
  )
  const stored = (await payload.findByID({
    collection,
    depth: 0,
    disableErrors: true,
    draft: false,
    id,
    locale: 'all',
    overrideAccess: true,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: {
      [titleField]: true,
      ...(publishes ? { _status: true } : {}),
    } as never,
  })) as null | Record<string, unknown>
  if (!stored) return []

  const indexed: (string | undefined)[] = []
  for (const code of codes) {
    if (!hasWords(inLanguage(stored[titleField], code))) continue
    if (publishes && inLanguage(stored._status, code) !== 'published') continue
    if (!publishes && entry.publicWhere) {
      const { totalDocs } = await payload.count({
        collection,
        ...(code ? { locale: code as never } : {}),
        overrideAccess: true,
        req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
        where: { and: [{ id: { equals: id } }, entry.publicWhere] },
      })
      if (totalDocs === 0) continue
    }
    indexed.push(code)
  }
  return indexed
}

/**
 * Writes a document's index row in every language it is indexed in, each
 * from the document read in that language (`beforeSyncWithSearch` maps
 * it); clears the title of a language it left, which every query asks for;
 * and drops the row when no language is left, or the document is gone or
 * in the trash. The plugin's own sync writes the saving language alone,
 * and its reindex reads the default language's published documents, so
 * content syncs both ways itself. Returns how many languages were written.
 */
export const syncEveryLanguage = async ({
  collection,
  id,
  req,
}: {
  collection: string
  id: number | string
  req: PayloadRequest
}): Promise<number> => {
  const { payload } = req
  const entry = searchableOf(payload).find(
    (candidate) => candidate.collection === collection,
  )
  if (!entry) return 0
  const { localization } = payload.config
  const codes: readonly (string | undefined)[] = localization
    ? localization.localeCodes
    : [undefined]
  const languages = await languagesOf(entry, id, codes, req)

  const {
    docs: [row, ...duplicates],
  } = (await payload.find({
    collection: SEARCH_SLUG,
    depth: 0,
    locale: 'all',
    overrideAccess: true,
    pagination: false,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: { priority: true, title: true } as never,
    where: {
      'doc.relationTo': { equals: collection },
      'doc.value': { equals: id },
    },
  })) as unknown as { docs: IndexRow[] }
  const stale =
    languages.length === 0 && row ? [row, ...duplicates] : duplicates
  if (stale.length > 0) {
    throwOnBulkErrors(
      await payload.delete({
        collection: SEARCH_SLUG,
        depth: 0,
        overrideAccess: true,
        req,
        where: { id: { in: stale.map((each) => each.id) } },
      }),
    )
  }
  if (languages.length === 0) return 0

  let rowId = row?.id
  const priority = row?.priority ?? entry.priority
  for (const code of languages) {
    // At the default depth, as the search plugin reads it: a
    // registration's `toRow` reads relationships from it.
    const localized = (await payload.findByID({
      collection: collection as CollectionSlug,
      draft: false,
      id,
      ...(code ? { locale: code as never } : {}),
      overrideAccess: true,
      req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    })) as unknown as Record<string, unknown>
    const data = {
      ...(await beforeSyncWithSearch({
        collectionSlug: collection,
        originalDoc: localized,
        payload,
        req,
        searchDoc: {
          doc: { relationTo: collection, value: String(id) },
          title: localized[entry.titleField ?? 'title'] as string,
        },
      })),
      priority,
    }
    const target = {
      collection: SEARCH_SLUG as CollectionSlug,
      data: data as never,
      depth: 0,
      ...(code ? { locale: code as never } : {}),
      overrideAccess: true,
      req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    }
    rowId = rowId
      ? (await payload.update({ ...target, id: rowId })).id
      : (await payload.create(target)).id
  }

  for (const code of codes) {
    if (!code || languages.includes(code)) continue
    if (!hasWords(inLanguage(row?.title, code))) continue
    await payload.update({
      collection: SEARCH_SLUG,
      data: { title: null },
      depth: 0,
      id: rowId!,
      locale: code as never,
      overrideAccess: true,
      req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    })
  }
  return languages.length
}

/**
 * Returns whether a save left the published version as it was: a draft
 * saved over it, such as an autosave. The admin sends a draft save as
 * `?draft=true`; a save from code says nothing, so the published row is
 * asked whether it still stands in the language saved. An unpublish is
 * neither, and is synced.
 */
const publishedVersionStands = async (
  collection: string,
  id: number | string,
  req: PayloadRequest,
): Promise<boolean> => {
  if (String(req.query?.draft) === 'true') return true
  const { totalDocs } = await req.payload.count({
    collection: collection as CollectionSlug,
    overrideAccess: true,
    req,
    where: {
      and: [{ id: { equals: id } }, { _status: { equals: 'published' } }],
    },
  })
  return totalDocs > 0
}

/**
 * Writes, after a save of an indexed collection, its row in every locale. A
 * draft saved over the published version, which is all the index holds,
 * leaves it as it was and is passed over; an unpublish is not, whatever
 * the drafts saved before it. A failed write fails the save: it runs in
 * the save's transaction, which a failed statement has already aborted, so
 * a save that swallowed it would report a document the database never kept.
 */
export const syncAfterChange: CollectionAfterChangeHook<
  TypeWithID & { _status?: unknown }
> = async ({ collection, doc, req }) => {
  if (
    doc._status === 'draft' &&
    (await publishedVersionStands(collection.slug, doc.id, req))
  ) {
    return doc
  }
  await syncEveryLanguage({ collection: collection.slug, id: doc.id, req })
  return doc
}
