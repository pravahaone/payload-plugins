import { isDeepStrictEqual } from 'node:util'

import { isolateObjectProperty } from 'payload'
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeDeleteHook,
  CollectionSlug,
  PayloadRequest,
  TaskConfig,
  TypeWithID,
} from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { getContentOptions } from '../options'
import { beforeSyncWithSearch } from './before-sync'
import { getSearchableRegistrations, type SearchableEntry } from './registry'

/** The index collection's slug: the search plugin's own, kept by content. */
export const SEARCH_SLUG = 'search'

/** A row of the index, as the sync reads it back. */
type IndexRow = {
  id: number | string
  priority?: null | number
  title?: unknown
}

/** Returns one locale's value of a field read with `locale: 'all'`. */
const inLanguage = (value: unknown, code: string | undefined): unknown =>
  code && value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)[code]
    : value

const hasWords = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().length > 0

/**
 * Returns the locales a document is indexed in: those it is published in
 * (for a collection that does not publish, every locale) where its
 * registration's `publicWhere` holds, each with a title of its own. The
 * title is read with no fallback, since "Publish all locales" marks a
 * locale published that has no words. Status and title come from one read
 * of every locale.
 */
const getLanguages = async (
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
    if (entry.publicWhere) {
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
  const entry = getSearchableRegistrations(payload).find(
    (candidate) => candidate.collection === collection,
  )
  if (!entry) return 0
  const { localization } = payload.config
  const codes: readonly (string | undefined)[] = localization
    ? localization.localeCodes
    : [undefined]
  const languages = await getLanguages(entry, id, codes, req)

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
export const syncSearchRows: CollectionAfterChangeHook<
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

/**
 * The relationship fields whose documents' names or titles an index row
 * holds (`beforeSyncWithSearch`).
 */
const NAMING_FIELDS = new Set(['byline', 'tags'])

/** An indexed document, by collection and id. */
type Indexed = { collection: string; id: number | string }

/**
 * Returns the indexed documents that name a document in their top-level
 * `byline` or `tags`, read from the stored row, which is the published
 * version where there is one. It reads ids alone.
 */
const getNamingDocuments = async (
  collection: string,
  id: number | string,
  req: PayloadRequest,
): Promise<Indexed[]> => {
  const { payload } = req
  const naming: Indexed[] = []
  for (const entry of getSearchableRegistrations(payload)) {
    const slug = entry.collection as CollectionSlug
    for (const field of payload.collections[slug]?.config.flattenedFields ??
      []) {
      if (
        field.type !== 'relationship' ||
        !NAMING_FIELDS.has(field.name) ||
        field.relationTo !== collection
      ) {
        continue
      }
      const { docs } = (await payload.find({
        collection: slug,
        depth: 0,
        overrideAccess: true,
        pagination: false,
        req,
        select: { id: true } as never,
        where: { [field.name]: { in: [id] } },
      })) as unknown as { docs: TypeWithID[] }
      for (const doc of docs) naming.push({ collection: slug, id: doc.id })
    }
  }
  return naming
}

/** The job that syncs the index rows naming a changed biography or tag. */
export const SYNC_INDEXED_NAMES_TASK = 'contentSyncIndexedNames'

/** When a job stops and leaves the rest to a new one, before a host's limit. */
const WALL_CLOCK_BUDGET_MS = 45_000

/**
 * What the job syncs: the documents given, or else those that name the
 * biography or tag given, found when the job runs.
 */
type NamingInput = {
  collection?: null | string
  documents?: Indexed[] | null
  id?: null | number | string
}

/**
 * Queues the job, in the request's transaction, so a save that rolls back
 * queues nothing. `queue()` is typed against an app's generated task list,
 * which this package cannot see.
 */
const queueNamingSync = (req: PayloadRequest, input: NamingInput) =>
  req.payload.jobs.queue({
    input,
    overrideAccess: true,
    req,
    task: SYNC_INDEXED_NAMES_TASK,
  } as never)

/**
 * Syncs the index rows of the documents the input names, in every
 * language, and returns how many it synced. Past `budgetMs` it queues the
 * rest as a new job and stops; it syncs at least one document first, so
 * each run moves on.
 */
export const syncIndexedNames = async (
  input: NamingInput,
  req: PayloadRequest,
  budgetMs = WALL_CLOCK_BUDGET_MS,
): Promise<number> => {
  const documents =
    input.documents ??
    (input.collection && input.id != null
      ? await getNamingDocuments(input.collection, input.id, req)
      : [])
  const startedAt = Date.now()
  let synced = 0
  for (const each of documents) {
    if (synced > 0 && Date.now() - startedAt >= budgetMs) {
      await queueNamingSync(req, { documents: documents.slice(synced) })
      break
    }
    await syncEveryLanguage({ ...each, req })
    synced += 1
  }
  return synced
}

/**
 * Syncs the index rows that copy a biography's name or a tag's title,
 * after either is saved or deleted (`syncIndexedNames`). Registered while the
 * plugin is disabled too, since its slug is a value of the jobs' task
 * column; it then syncs nothing. A failed run is tried again: a sync
 * writes the same rows each time.
 */
export const syncIndexedNamesTask: TaskConfig<{
  input: NamingInput
  output: { synced: number }
}> = {
  slug: SYNC_INDEXED_NAMES_TASK,
  inputSchema: [
    { name: 'collection', type: 'text' },
    { name: 'id', type: 'json' },
    { name: 'documents', type: 'json' },
  ],
  outputSchema: [{ name: 'synced', type: 'number' }],
  retries: 3,
  handler: async ({ input, req }) => ({
    output: {
      synced: getContentOptions(req.payload).disabled
        ? 0
        : await syncIndexedNames(input, req),
    },
  }),
}

/**
 * Returns whether a save may have changed what an index row copies from the
 * document: the `field` it copies or the status. A save with a draft
 * status that is not a draft save writes the stored row as a draft, which
 * unpublishes it when a draft was pending over a published version; the
 * version read before the save is that draft, so it cannot tell, and such
 * a save counts as a change.
 */
const changesWhatRowsCopy = (
  field: string,
  doc: Record<string, unknown>,
  previousDoc: Record<string, unknown> | undefined,
): boolean =>
  doc._status === 'draft' ||
  doc._status !== previousDoc?._status ||
  !isDeepStrictEqual(doc[field], previousDoc?.[field])

/**
 * Queues, after a biography or a tag is saved, the sync of the index rows
 * that name it in `byline` or `tags`, which copy its `field` (a
 * biography's name, a tag's title). A save that changes neither that
 * field nor the status queues nothing, nor does a draft save, which leaves
 * the published version the index holds as it was; an unpublish is
 * queued. A new document is named by nothing yet.
 */
export const syncIndexedNamesAfterChange =
  (
    field: string,
  ): CollectionAfterChangeHook<TypeWithID & Record<string, unknown>> =>
  async ({ collection, doc, draft, operation, previousDoc, req }) => {
    if (operation !== 'update' || draft) return doc
    if (!changesWhatRowsCopy(field, doc, previousDoc)) return doc
    await queueNamingSync(req, { collection: collection.slug, id: doc.id })
    return doc
  }

const NAMING = 'pravaha.content.search.naming'

/** Returns the documents found before each delete in this request, by key. */
const getPendingNaming = (req: PayloadRequest): Map<string, Indexed[]> => {
  const context = req.context as Record<string, unknown>
  context[NAMING] ??= new Map<string, Indexed[]>()
  return context[NAMING] as Map<string, Indexed[]>
}

/**
 * Records, before a biography or a tag is deleted, the documents that name
 * it, for `queueNamingSyncOnDelete`. The delete removes the relationship
 * rows, so they cannot be found after it.
 */
export const getNamingBeforeDelete: CollectionBeforeDeleteHook = async ({
  collection,
  id,
  req,
}) => {
  getPendingNaming(req).set(
    `${collection.slug}:${id}`,
    await getNamingDocuments(collection.slug, id, req),
  )
}

/**
 * Queues, after a biography or a tag is deleted, the sync of the index
 * rows of the documents that named it, given by id since the job can no
 * longer find them.
 */
export const queueNamingSyncOnDelete: CollectionAfterDeleteHook<
  TypeWithID
> = async ({ collection, doc, id, req }) => {
  const key = `${collection.slug}:${id}`
  const naming = getPendingNaming(req).get(key) ?? []
  getPendingNaming(req).delete(key)
  if (naming.length > 0) await queueNamingSync(req, { documents: naming })
  return doc
}
