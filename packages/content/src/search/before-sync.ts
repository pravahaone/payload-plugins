import type { BeforeSync, DocToSync } from '@payloadcms/plugin-search/types'

import { getId } from '@pravahaone/shared'
import { buildPublishedWhere } from '@pravahaone/shared/payload'

import { getBylineNames } from '../lib/format-byline'
import { getContentSlugMap } from '../options'
import { getSlug } from '../slugs'
import { extractPlainText } from './extract-plain-text'
import { getSearchableRegistrations } from './registry'

/**
 * Maps one source document, already in the locale being synced, into its
 * index row: the body from whichever of `content`, `body` or `layout` the
 * collection has, the byline's names, linked and printed, and the tags'
 * titles. A collection with none of these still syncs its title, slug and
 * meta, and a registration's `toRow` is applied last. Every field written is
 * `localized` in the field overrides, since the sync runs once per locale.
 */
export const beforeSyncWithSearch: BeforeSync = async ({
  originalDoc,
  payload,
  req,
  searchDoc,
}) => {
  const collection = searchDoc.doc.relationTo
  const registered = getSearchableRegistrations(payload).find(
    (entry) => entry.collection === collection,
  )

  const {
    body,
    byline,
    content,
    id,
    layout,
    meta,
    printedByline,
    slug,
    tags,
    title,
  } = originalDoc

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

  // The byline's names, never `authors`, who may edit: the biographies a
  // visitor reads, published, fetched here since the sync reads at depth 0,
  // then the printed names.
  const biographies = getSlug(getContentSlugMap(payload), 'biographies')
  const linked =
    Array.isArray(byline) && byline.length > 0
      ? (
          await payload.find({
            collection: biographies,
            depth: 0,
            draft: false,
            limit: byline.length,
            pagination: false,
            select: { name: true } as never,
            where: {
              and: [
                { id: { in: byline.flatMap((entry) => getId(entry) ?? []) } },
                buildPublishedWhere(payload, biographies, req.locale),
              ],
            },
            overrideAccess: true,
            // The sync's own transaction, so a biography saved with it is read.
            req,
          })
        ).docs
      : []
  const names = getBylineNames({ byline: linked, printedByline })
  if (names.length > 0) modifiedDoc.authorNames = names.join(', ')

  if (Array.isArray(tags) && tags.length > 0) {
    // A tag may arrive as a bare id at `depth: 0`; a failure is logged with
    // the document's collection and id.
    try {
      modifiedDoc.tags = tags.map((tag) => ({
        relationTo: getContentSlugMap(payload).tags,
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
