import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  PayloadRequest,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { hasSideEffectsDisabled } from '@pravahaone/shared/payload'

import { queueEpubForPublication } from '../jobs/queue-epub'
import { hasKindEpub } from '../options'
import { ENTRIES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import type { Publication, PublicationEntry } from '../types'

/**
 * Marks a publication's ePub out of date and queues its generation, where
 * its kind has an ePub. The time of the change is stored in
 * `epubChangedAt`, so a file built from entries read before it is withheld
 * until the next generation. A kind with none is never marked, so its page
 * never says an ePub is coming.
 */
const markStaleAndQueue = async (
  publicationId: number | string,
  req: PayloadRequest,
): Promise<void> => {
  // Cast to the plugin's type: an app with no generated types gets the
  // fallback rather than Payload's untyped document.
  const publication = (await req.payload.findByID({
    collection: PUBLICATIONS_SLUG,
    depth: 0,
    draft: false,
    id: publicationId,
    overrideAccess: true,
    req,
  })) as Publication
  if (!hasKindEpub(req.payload, publication.kind)) return
  // The stored row, through the adapter: Payload's update starts from the
  // latest version and would publish, or unpublish, an editor's pending
  // draft of the publication.
  await req.payload.db.updateOne({
    collection: PUBLICATIONS_SLUG,
    data: { epubChangedAt: new Date().toISOString() },
    id: publicationId,
    req,
    returning: false,
  })
  await queueEpubForPublication(req.payload, publication, req)
}

/**
 * The stored row of an entry: its publication, and its status, which is
 * kept per locale wherever Payload localizes the status.
 */
type StoredEntry = {
  _status?: unknown
  publication: PublicationEntry['publication']
}

/**
 * Returns whether a stored row is published in any language, which puts the
 * entry in that language's ePub.
 */
const isPublished = ({ _status: status }: StoredEntry): boolean =>
  status && typeof status === 'object'
    ? Object.values(status).includes('published')
    : status === 'published'

const STORED = 'pravaha.publication.storedEntry'

const getStoredEntries = (req: PayloadRequest): Map<string, StoredEntry> => {
  const context = req.context as Record<string, unknown>
  let map = context[STORED] as Map<string, StoredEntry> | undefined
  if (!map) {
    map = new Map()
    context[STORED] = map
  }
  return map
}

/**
 * Keeps the stored row of an entry about to be saved on the request, for
 * `queueEpubOnEntryChange`: it names the publication whose ePub holds the
 * entry. Read through the adapter, because Payload's previous document is
 * the latest version, which may be a draft that has already moved the entry.
 */
export const getEntryBeforeChange: CollectionBeforeChangeHook<
  PublicationEntry
> = async ({ data, draft, operation, originalDoc, req }) => {
  if (
    operation !== 'update' ||
    draft ||
    originalDoc?.id === undefined ||
    hasSideEffectsDisabled(req.context, 'publicationSkip')
  ) {
    return data
  }
  const stored = await req.payload.db.findOne<
    StoredEntry & { id: number | string }
  >({
    collection: ENTRIES_SLUG,
    req,
    select: { _status: true, publication: true },
    where: { id: { equals: originalDoc.id } },
  })
  if (stored) getStoredEntries(req).set(String(originalDoc.id), stored)
  return data
}

/**
 * Marks the publication's ePub out of date and queues its generation after
 * a change to an entry that is or was published, an unpublish included. A
 * draft saved over a published entry changes nothing. A published entry
 * moved to another publication marks both: the ePub it left still holds it.
 */
export const queueEpubOnEntryChange: CollectionAfterChangeHook<
  PublicationEntry
> = async ({ doc, draft, previousDoc, req }) => {
  if (draft || hasSideEffectsDisabled(req.context, 'publicationSkip'))
    return doc
  const stored = getStoredEntries(req).get(String(doc.id))
  getStoredEntries(req).delete(String(doc.id))
  const publicationId = getId(doc.publication)
  const storedId = stored && isPublished(stored) && getId(stored.publication)
  if (storedId && String(storedId) !== String(publicationId)) {
    await markStaleAndQueue(storedId, req)
  }
  if (!publicationId) return doc
  const published =
    doc._status === 'published' ||
    previousDoc?._status === 'published' ||
    (stored !== undefined && isPublished(stored))
  if (published) await markStaleAndQueue(publicationId, req)
  return doc
}

/**
 * Marks the publication's ePub out of date and queues its generation after
 * a published entry is deleted.
 */
export const queueEpubOnEntryDelete: CollectionAfterDeleteHook<
  PublicationEntry
> = async ({ doc, req }) => {
  if (hasSideEffectsDisabled(req.context, 'publicationSkip')) return doc
  const publicationId = getId(doc.publication)
  if (publicationId && doc._status === 'published') {
    await markStaleAndQueue(publicationId, req)
  }
  return doc
}
