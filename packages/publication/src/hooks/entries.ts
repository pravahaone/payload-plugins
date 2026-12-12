import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  PayloadRequest,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { sideEffectsDisabled } from '@pravahaone/shared/payload'

import { queueEpubForPublication } from '../jobs/queue'
import { ENTRIES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import type { Publication, PublicationEntry } from '../types'

/**
 * The publication's generated ePub is stale: the time of the change is
 * kept, so a file read from the entries before it is withheld until the
 * next generation rather than served out of date, and that generation is
 * queued.
 */
const markStaleAndQueue = async (
  publicationId: number | string,
  req: PayloadRequest,
): Promise<void> => {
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
  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  const publication = (await req.payload.findByID({
    collection: PUBLICATIONS_SLUG,
    depth: 0,
    draft: false,
    id: publicationId,
    overrideAccess: true,
    req,
  })) as Publication
  await queueEpubForPublication(req.payload, publication, req)
}

/**
 * The stored row of an entry: its publication, and its status, which is
 * kept per language wherever Payload localizes the status.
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

const storedEntries = (req: PayloadRequest): Map<string, StoredEntry> => {
  const context = req.context as Record<string, unknown>
  let map = context[STORED] as Map<string, StoredEntry> | undefined
  if (!map) {
    map = new Map()
    context[STORED] = map
  }
  return map
}

/**
 * Keeps the stored row of an entry about to be saved, for
 * `markPublicationStale`: it says which publication's book holds the entry.
 * Read through the adapter, because Payload's previous document is the
 * latest version, which may be a draft that has already moved the entry.
 */
export const rememberStoredEntry: CollectionBeforeChangeHook<
  PublicationEntry
> = async ({ data, draft, operation, originalDoc, req }) => {
  if (
    operation !== 'update' ||
    draft ||
    originalDoc?.id === undefined ||
    sideEffectsDisabled(req.context, 'publicationSkip')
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
  if (stored) storedEntries(req).set(String(originalDoc.id), stored)
  return data
}

/**
 * A change to an entry that is or was published, an unpublish included,
 * makes the publication's ePub stale and queues its generation. A draft
 * saved over a published entry leaves the book as it was. A published
 * entry moved to another publication makes both books stale: the one it
 * left still holds it.
 */
export const markPublicationStale: CollectionAfterChangeHook<
  PublicationEntry
> = async ({ doc, draft, previousDoc, req }) => {
  if (draft || sideEffectsDisabled(req.context, 'publicationSkip')) return doc
  const stored = storedEntries(req).get(String(doc.id))
  storedEntries(req).delete(String(doc.id))
  const publicationId = idOf(doc.publication)
  const storedId = stored && isPublished(stored) && idOf(stored.publication)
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

/** A deleted entry that was published leaves the ePub stale in the same way. */
export const markPublicationStaleOnDelete: CollectionAfterDeleteHook<
  PublicationEntry
> = async ({ doc, req }) => {
  if (sideEffectsDisabled(req.context, 'publicationSkip')) return doc
  const publicationId = idOf(doc.publication)
  if (publicationId && doc._status === 'published') {
    await markStaleAndQueue(publicationId, req)
  }
  return doc
}
