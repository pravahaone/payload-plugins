import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type PayloadRequest,
} from 'payload'

import { updateWithoutHooks } from '@pravahaone/payload-content'
import { syncEveryLanguage } from '@pravahaone/payload-content/search'
import { hasSideEffectsDisabled } from '@pravahaone/shared/payload'

import { getPublishedPublicationAccess, type PublishedAccess } from '../access'
import { queueEpubForPublication } from '../jobs/queue-epub'
import { ENTRIES_SLUG, FILES_SLUG } from '../slugs'
import type { Publication } from '../types'

const LIVE = 'pravaha.publication.live'

const getLiveWalls = (req: PayloadRequest): Map<string, PublishedAccess> => {
  const context = req.context as Record<string, unknown>
  let map = context[LIVE] as Map<string, PublishedAccess> | undefined
  if (!map) {
    map = new Map()
    context[LIVE] = map
  }
  return map
}

/**
 * Keeps the publication's published `access` value and slug from before the
 * save on the request, for `syncAccessToEntries` to compare with.
 */
export const getPublicationAccessBeforeChange: CollectionBeforeChangeHook<
  Publication
> = async ({ operation, originalDoc, req, data }) => {
  if (operation === 'update' && originalDoc?.id !== undefined) {
    getLiveWalls(req).set(
      String(originalDoc.id),
      await getPublishedPublicationAccess(req, originalDoc.id),
    )
  }
  return data
}

/**
 * Copies the publication's published `access` value to its entries and
 * files, and updates the entries' search results, which carry it and the
 * publication's slug, after a publish, an unpublish or a change of `access`
 * or slug. Read from the stored row, so a draft changes nothing.
 *
 * The copy is written through the adapter to the stored row and the latest
 * version: a Local API save of an entry would publish its stored state as
 * a new version over its editor's pending draft. The field is not
 * localized, so one write covers every locale.
 */
export const syncAccessToEntries: CollectionAfterChangeHook<
  Publication
> = async ({ doc, req }) => {
  const before = getLiveWalls(req).get(String(doc.id))
  const now = await getPublishedPublicationAccess(req, doc.id)
  if (!before || (before.access === now.access && before.slug === now.slug)) {
    return doc
  }
  const { payload } = req
  for (const collection of [ENTRIES_SLUG, FILES_SLUG] as const) {
    const rows = await payload.db.find({
      collection,
      // Every row: one left with the old value would stay open to its readers.
      limit: 0,
      pagination: false,
      req,
      select: { access: true, id: true } as never,
      where: { publication: { equals: doc.id } },
    })
    for (const row of rows.docs as {
      access?: null | string
      id: number | string
    }[]) {
      if ((row.access ?? null) !== now.access) {
        await updateWithoutHooks({
          collection,
          data: { access: now.access },
          id: row.id,
          req,
        })
      }
      if (collection === ENTRIES_SLUG) {
        await syncEveryLanguage({ collection, id: row.id, req })
      }
    }
  }
  return doc
}

/**
 * Queues the ePub generation of a published publication, one job per locale
 * the `epub` option gives its kind; a digitized publication, or one of a
 * kind set to `false`, gets none.
 */
export const queueEpubOnPublish: CollectionAfterChangeHook<
  Publication
> = async ({ doc, req }) => {
  if (hasSideEffectsDisabled(req.context, 'publicationSkip')) return doc
  await queueEpubForPublication(req.payload, doc, req)
  return doc
}

/**
 * Refuses, with a 409, to delete a publication that still has entries or
 * files, which the database would keep, published, with no publication. Its
 * files are not deleted with it, since deleting a file is a permission of
 * its own. The message says how many there are.
 */
export const assertCanDeletePublication: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const entries = await req.payload.count({
    collection: ENTRIES_SLUG,
    overrideAccess: true,
    req,
    where: { publication: { equals: id } },
  })
  if (entries.totalDocs > 0) {
    // server-string: staff deleting a publication in the panel, worded there by req.t
    throw new APIError(
      req.t(
        'publication:publications.deleteRefusedEntries' as never,
        { count: entries.totalDocs } as never,
      ),
      409,
    )
  }
  const { totalDocs } = await req.payload.count({
    collection: FILES_SLUG,
    overrideAccess: true,
    req,
    where: { publication: { equals: id } },
  })
  if (totalDocs > 0) {
    // server-string: staff deleting a publication in the panel, worded there by req.t
    throw new APIError(
      req.t(
        'publication:publications.deleteRefused' as never,
        { count: totalDocs } as never,
      ),
      409,
    )
  }
}
