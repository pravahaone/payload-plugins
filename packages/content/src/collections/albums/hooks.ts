// server-strings: staff — an album is removed only by whoever keeps the
// albums, in the panel.
import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type PayloadRequest,
  type Where,
} from 'payload'

import { idOf } from '@pravahaone/shared'

import { isPublished } from '../../lib/published-status'
import type { Album, AlbumPhoto } from '../../types'
import { albumPhotosSlugOf, albumsSlugOf } from './access'

/**
 * The wall an album puts on its photos: its own while it is published, and
 * none while it is not, which no reader outside the panel passes. Read
 * from the album's stored row, which a draft saved over a published album
 * leaves as it was.
 */
const liveAccessOf = async (
  req: PayloadRequest,
  album: number | string,
): Promise<null | string> => {
  const stored = (await req.payload.db.findOne({
    collection: albumsSlugOf(req),
    req,
    where: { id: { equals: album } },
  })) as { _status?: unknown; access?: null | string } | null
  return isPublished(stored?._status) ? (stored?.access ?? null) : null
}

/**
 * A photo carries its album's wall, copied at every save of the photo, so
 * that the file route decides on the photo alone.
 */
export const copyAlbumAccess: CollectionBeforeChangeHook<AlbumPhoto> = async ({
  data,
  originalDoc,
  req,
}) => {
  const album = idOf(data.album) ?? idOf(originalDoc?.album)
  data.albumAccess = album ? await liveAccessOf(req, album) : null
  return data
}

/**
 * Copies an album's publish, unpublish or changed `access` to every photo
 * of the album. Written through the database adapter, one column, since
 * the photos keep no versions and nothing else of them changes.
 */
export const propagateAlbumAccess: CollectionAfterChangeHook<Album> = async ({
  doc,
  req,
}) => {
  const wall = await liveAccessOf(req, doc.id)
  // Only the photos whose copy differs: a draft saved over a published
  // album changes nothing, and an album may hold hundreds of photos.
  const differs: Where =
    wall === null
      ? { albumAccess: { exists: true } }
      : {
          or: [
            { albumAccess: { exists: false } },
            { albumAccess: { not_equals: wall } },
          ],
        }
  await req.payload.db.updateMany({
    collection: albumPhotosSlugOf(req),
    data: { albumAccess: wall },
    req,
    returning: false,
    where: { and: [{ album: { equals: doc.id } }, differs] },
  })
  return doc
}

/**
 * Sets who reviewed the photo and when, whenever the review status
 * changes, and on a photo added already reviewed.
 */
export const stampReview: CollectionBeforeChangeHook<AlbumPhoto> = ({
  data,
  originalDoc,
  req,
}) => {
  const review = data.review
  if (!review?.status) return data
  const before = originalDoc?.review?.status
  if (review.status === (before ?? 'pending')) return data
  data.review = {
    ...review,
    at: new Date().toISOString(),
    by: req.user?.id ?? null,
  }
  return data
}

/**
 * Refuses to delete an album that still has photos, since removing each
 * photo is a decision about that picture. Its photos are removed first,
 * one by one or together from the photos' list.
 */
export const refuseRemovingFullAlbum: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { totalDocs } = await req.payload.count({
    collection: albumPhotosSlugOf(req),
    overrideAccess: true,
    req,
    where: { album: { equals: id } },
  })
  if (totalDocs > 0) {
    throw new APIError(
      `This album still has ${totalDocs} photo(s). Remove them before the album.`,
      409,
    )
  }
}
