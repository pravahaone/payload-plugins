import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeDeleteHook,
} from 'payload'

import { sideEffectsDisabled } from '@pravahaone/shared/payload'

import { queueEpubForPublication } from '../jobs/queue'
import { ENTRIES_SLUG, FILES_SLUG } from '../slugs'
import type { Publication } from '../types'

/**
 * A changed wall reaches every entry and file of the publication. The copy
 * is written through the adapter, by id, to the stored row and, where the
 * collection keeps versions, to the latest version as well: a Local API
 * re-save of an entry would write its stored (published) state as a new
 * published version and displace whatever draft its editor had pending,
 * while the adapter changes one column and nothing else. The field itself
 * is not localized, so one write covers every language.
 */
export const propagateAccess: CollectionAfterChangeHook<Publication> = async ({
  doc,
  previousDoc,
  req,
}) => {
  if (!previousDoc || doc.access === previousDoc.access) return doc
  const { payload } = req
  for (const collection of [ENTRIES_SLUG, FILES_SLUG] as const) {
    const rows = await payload.db.find({
      collection,
      // Every row: one left with the old value would stay open to its readers.
      limit: 0,
      pagination: false,
      req,
      select: { id: true } as never,
      where: { publication: { equals: doc.id } },
    })
    for (const row of rows.docs as { id: number | string }[]) {
      await payload.db.updateOne({
        collection,
        data: { access: doc.access },
        id: row.id,
        req,
        returning: false,
      })
      if (!payload.collections[collection]?.config.versions) continue
      // By id, never by `where`: asked to update the versions a `where`
      // matches, the adapter inserts an empty one instead.
      const latest = await payload.findVersions({
        collection,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        pagination: false,
        req,
        where: {
          and: [{ parent: { equals: row.id } }, { latest: { equals: true } }],
        },
      })
      const [version] = latest.docs
      if (version) {
        await payload.db.updateVersion({
          collection,
          id: version.id,
          req,
          returning: false,
          versionData: { version: { access: doc.access } },
        })
      }
    }
  }
  return doc
}

/**
 * Publishing generates the ePub from the published entries, in the
 * languages the site's `epub` option gives the publication's kind; a
 * publication that keeps its original edition as the download, or a kind
 * the site switched off, generates nothing.
 */
export const queueEpubOnPublish: CollectionAfterChangeHook<
  Publication
> = async ({ doc, req }) => {
  if (sideEffectsDisabled(req.context, 'publicationSkip')) return doc
  await queueEpubForPublication(req.payload, doc, req)
  return doc
}

/**
 * A publication is not deleted from under its files, which cannot stand
 * without it and whose removal is a permission of its own: the refusal says
 * how many there are, where the database would refuse with an error of its
 * own.
 */
export const refuseWhileItHasFiles: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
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
