import type { BeforeSync, DocToSync } from '@payloadcms/plugin-search/types'

import { idOf } from '@pravahaone/shared'

import { contentSlugsOf } from '../options'
import { slugOf } from '../slugs'
import { extractPlainText } from './extract-plain-text'
import { searchableOf } from './registry'

/**
 * Maps one source document, already in the locale being synced, into its
 * index row: the body from whichever of `content`, `body` or `layout` the
 * collection has, the byline's names and the tags' titles. A collection
 * with none of these still syncs its title, slug and meta, and a module's
 * registered `toRow` is applied last. Every field written here is
 * `localized` in the field overrides, since the sync runs once per locale.
 */
export const beforeSyncWithSearch: BeforeSync = async ({
  originalDoc,
  payload,
  req,
  searchDoc,
}) => {
  const collection = searchDoc.doc.relationTo
  const registered = searchableOf(payload).find(
    (entry) => entry.collection === collection,
  )

  const { body, content, id, layout, byline, meta, slug, title, tags } =
    originalDoc

  // One of these per collection; `extractPlainText` walks blocks and rich text.
  const bodySource = content ?? body ?? layout

  const modifiedDoc: DocToSync = {
    ...searchDoc,

    authorNames: '',

    bodyText: extractPlainText(bodySource),

    meta: {
      ...meta,
      description: meta?.description,
      // Absent without an image; an id or a document, by `depth`.
      image: meta?.image?.id ?? meta?.image,
      title: meta?.title || title,
    },

    // The slug, or the collection's `addressField` (a page's path).
    slug:
      (registered?.addressField &&
        (originalDoc as Record<string, unknown>)[registered.addressField]) ||
      slug,

    tags: [],
  }

  // The byline's names, never `authors`, who may edit.
  // The sync reads at depth 0, so the public biographies are fetched here.
  if (Array.isArray(byline) && byline.length > 0) {
    const ids = byline.flatMap((entry) => idOf(entry) ?? [])
    const { docs } = await payload.find({
      collection: slugOf(contentSlugsOf(payload), 'biographies'),
      depth: 0,
      limit: ids.length,
      pagination: false,
      select: { name: true } as never,
      where: { id: { in: ids } },
      overrideAccess: true,
      // The sync's own transaction, so a biography saved with it is read.
      req,
    })
    const names = docs
      .map((doc) => (doc as { name?: unknown }).name)
      .filter(
        (name): name is string => typeof name === 'string' && name.length > 0,
      )
    if (names.length > 0) modifiedDoc.authorNames = names.join(', ')
  }

  if (Array.isArray(tags) && tags.length > 0) {
    // A tag may arrive as a bare id at `depth: 0`; a failure is logged with
    // the document's collection and id.
    try {
      modifiedDoc.tags = tags.map((tag) => ({
        relationTo: contentSlugsOf(payload).tags,
        title: tag.title,
        tagId: String(tag.id),
      }))
    } catch (err) {
      payload.logger.error({
        err,
        msg: `Search sync: could not flatten tags for ${collection}:${id}.`,
      })
    }
  }

  if (registered?.toRow) {
    Object.assign(modifiedDoc, registered.toRow(originalDoc))
  }

  return modifiedDoc
}
