// server-strings: staff — an album is removed only by whoever keeps the
// albums, in the panel.
import {
  APIError,
  Forbidden,
  ValidationError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type PayloadRequest,
  type Where,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { isPublished } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import type { Album, AlbumPhoto } from '../../types'
import { getAlbumPhotosSlug, getAlbumsSlug } from './access'

/**
 * Returns the `access` value an album gives its photos: its own while it is
 * published, and none while it is not, which no reader outside the panel
 * passes. Read from the album's stored row, which a draft saved over a
 * published album leaves as it was.
 */
const getPublishedAlbumAccess = async (
  req: PayloadRequest,
  album: number | string,
): Promise<null | string> => {
  const stored = (await req.payload.db.findOne({
    collection: getAlbumsSlug(req),
    req,
    where: { id: { equals: album } },
  })) as { _status?: unknown; access?: null | string } | null
  return isPublished(stored?._status) ? (stored?.access ?? null) : null
}

/**
 * Copies the album's `access` value onto the photo at every save of the
 * photo, so that the file route decides on the photo alone.
 */
export const syncAccessFromAlbum: CollectionBeforeChangeHook<
  AlbumPhoto
> = async ({ data, originalDoc, req }) => {
  const album = getId(data.album) ?? getId(originalDoc?.album)
  data.albumAccess = album ? await getPublishedAlbumAccess(req, album) : null
  return data
}

/**
 * Copies an album's publish, unpublish or changed `access` to every photo
 * of the album. Written through the database adapter, one column, since
 * the photos keep no versions and nothing else of them changes.
 */
export const syncAccessToPhotos: CollectionAfterChangeHook<Album> = async ({
  doc,
  req,
}) => {
  const wall = await getPublishedAlbumAccess(req, doc.id)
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
    collection: getAlbumPhotosSlug(req),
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
export const setReviewer: CollectionBeforeChangeHook<AlbumPhoto> = ({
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
 * Returns how many readers an `access` value admits, widest first:
 * `public`, `member`, an audience.
 */
const breadth = (access: unknown): number =>
  access === 'public' ? 0 : access === 'member' ? 1 : 2

/**
 * Returns whether a photo's `access` now admits someone it did not: wider,
 * or another audience.
 */
const widens = (before: unknown, after: unknown): boolean =>
  before !== after && (breadth(after) < breadth(before) || breadth(after) === 2)

/** The fields Payload sets from a new file, before the collection's hooks. */
const FILE_FIELDS = ['filename', 'filesize', 'mimeType', 'width', 'height']

/**
 * Returns whether the write puts a new picture on the photo: one of the
 * fields Payload sets from a file differs from the stored row, so an
 * overwrite under the same name counts too.
 */
const replacesFile = (data: object, originalDoc: object): boolean =>
  FILE_FIELDS.some((field) => {
    const next = (data as Record<string, unknown>)[field]
    return (
      next !== undefined &&
      next !== (originalDoc as Record<string, unknown>)[field]
    )
  })

/**
 * Refuses to show a photo in a published album without `publishContent`
 * and the consent the album asks at its publish: approving a photo,
 * showing an approved one to more people, or putting a new picture on a
 * shown one, while the album's stored row is published. The consent is kept with the review: who, when and the
 * sentence. A write no person makes (a job, a seed) is not checked.
 */
export const assertCanPublishPhoto: CollectionBeforeChangeHook<
  AlbumPhoto & { confirmConsent?: boolean }
> = async ({ collection, data, originalDoc, req }) => {
  if (!req.user) return data
  const status = data.review?.status ?? originalDoc?.review?.status
  if (status !== 'approved') return data
  const album = getId(data.album) ?? getId(originalDoc?.album)
  // Shown before only in this album: a move into another is a publish there.
  const wasShown =
    originalDoc?.review?.status === 'approved' &&
    getId(originalDoc.album) === album
  if (
    wasShown &&
    !widens(originalDoc?.access, data.access ?? originalDoc?.access) &&
    !replacesFile(data, originalDoc)
  ) {
    return data
  }
  if (!album || (await getPublishedAlbumAccess(req, album)) === null)
    return data
  if (!hasAnyPermission(req, 'publishContent')) throw new Forbidden(req.t)
  if (data.confirmConsent !== true) {
    throw new ValidationError(
      {
        collection: collection.slug,
        errors: [
          {
            message: req.t('content:albums.photos.consentRequired' as never),
            path: 'confirmConsent',
          },
        ],
      },
      req.t,
    )
  }
  data.review = {
    ...originalDoc?.review,
    ...data.review,
    at: new Date().toISOString(),
    by: req.user.id,
    consentWording: req.t('content:albums.consent.wording' as never),
  } as typeof data.review
  return data
}

/**
 * Refuses to delete an album that still has photos, since removing each
 * photo is a decision about that picture. Its photos are removed first,
 * one by one or together from the photos' list.
 */
export const assertNoAlbumPhotos: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { totalDocs } = await req.payload.count({
    collection: getAlbumPhotosSlug(req),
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
