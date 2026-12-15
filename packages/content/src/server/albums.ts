import type { FlattenedJoinField, Payload, TypedLocale, Where } from 'payload'

import {
  buildPublishedWhere,
  getDefaultLocale,
} from '@pravahaone/shared/payload'

import {
  getAlbumPhotosSlug,
  getAlbumsSlug,
  canManageAlbumsOrAddPhotos,
} from '../collections/albums/access'
import type { Album, AlbumPhoto } from '../types'

/**
 * Who is reading, in which language: every album read runs as the
 * request's user with access enforced, so a page shows what its reader may
 * see and nothing is decided here. The pages that read these are rendered
 * per request.
 */
export type AlbumReader = {
  locale: string
  payload: Payload
  user: Parameters<Payload['find']>[0]['user']
}

const asReader = ({ locale, user }: AlbumReader) => ({
  draft: false,
  locale: locale as TypedLocale,
  overrideAccess: false,
  user,
})

/**
 * Returns the constraint to published albums, whoever reads: whoever works
 * on the albums may read drafts, and a page shows none.
 */
const publishedAlbums = ({ locale, payload }: AlbumReader): Where =>
  buildPublishedWhere(payload, getAlbumsSlug({ payload }), locale)

/**
 * Returns the constraint to approved photos for whoever works on the
 * albums, who reads every photo; anyone else is held to it by the photos'
 * read access already.
 */
const approvedFor = (reader: AlbumReader): Where[] =>
  canManageAlbumsOrAddPhotos({
    payload: reader.payload,
    user: reader.user ?? null,
  })
    ? [{ 'review.status': { equals: 'approved' } }]
    : []

/** Returns the order an editor dragged an album's photos into: the join's. */
const photoOrder = (payload: Payload): string | undefined => {
  const join = payload.collections[
    getAlbumsSlug({ payload })
  ]?.config.flattenedFields.find((field) => field.name === 'photos') as
    | FlattenedJoinField
    | undefined
  return typeof join?.defaultSort === 'string' ? join.defaultSort : undefined
}

/** Returns the published albums the reader may see, newest first. */
export const getAlbums = async (
  reader: AlbumReader,
  { limit = 60, where }: { limit?: number; where?: Where } = {},
): Promise<Album[]> => {
  const { docs } = await reader.payload.find({
    collection: getAlbumsSlug(reader),
    ...asReader(reader),
    depth: 1,
    joins: false,
    limit,
    pagination: false,
    sort: '-date',
    where: { and: [publishedAlbums(reader), ...(where ? [where] : [])] },
  })
  return docs as Album[]
}

/** How many photos an album's page reads at a time. */
export const ALBUM_PAGE_SIZE = 100

/** One album and the photos of it the reader may see. */
export type AlbumView = {
  album: Album
  /**
   * Whether the album holds approved photos that a signed-in member could
   * see and this reader, signed out, does not. Their number is not said.
   */
  morePhotosSignedIn: boolean
  /** The first of the photos the reader may see, at most `limit`. */
  photos: AlbumPhoto[]
  /** How many photos the reader may see in all. */
  totalPhotos: number
}

/**
 * Returns an album by its slug, with its first `limit` photos in order;
 * null where the reader may not see it.
 */
export const getAlbum = async (
  reader: AlbumReader,
  slug: string,
  { limit = ALBUM_PAGE_SIZE }: { limit?: number } = {},
): Promise<AlbumView | null> => {
  const { payload, user } = reader
  const album = (await payload.findOne({
    collection: getAlbumsSlug({ payload }),
    ...asReader(reader),
    depth: 1,
    joins: false,
    where: { and: [{ slug: { equals: slug } }, publishedAlbums(reader)] },
  })) as Album | null
  if (!album) return null

  const { docs: photos, totalDocs: totalPhotos } = await payload.find({
    collection: getAlbumPhotosSlug({ payload }),
    ...asReader(reader),
    depth: 0,
    limit,
    ...(photoOrder(payload) ? { sort: photoOrder(payload) } : {}),
    where: { and: [{ album: { equals: album.id } }, ...approvedFor(reader)] },
  })

  let morePhotosSignedIn = false
  if (!user) {
    // Audiences are left out: signing in alone does not show their photos.
    const { totalDocs } = await payload.count({
      collection: getAlbumPhotosSlug({ payload }),
      overrideAccess: true,
      where: {
        and: [
          { album: { equals: album.id } },
          { 'review.status': { equals: 'approved' } },
          { access: { in: ['public', 'member'] } },
        ],
      },
    })
    morePhotosSignedIn = totalDocs > totalPhotos
  }
  return {
    album,
    morePhotosSignedIn,
    photos: photos as AlbumPhoto[],
    totalPhotos,
  }
}

/**
 * Returns whether a published album is at the slug for someone who signs
 * in, so a signed-out reader of an album behind sign-in is asked to sign in
 * rather than shown nothing. Its title is not read.
 */
export const isAlbumBehindSignIn = async (
  payload: Payload,
  slug: string,
): Promise<boolean> => {
  const { totalDocs } = await payload.count({
    collection: getAlbumsSlug({ payload }),
    overrideAccess: true,
    where: {
      and: [
        { slug: { equals: slug } },
        buildPublishedWhere(
          payload,
          getAlbumsSlug({ payload }),
          getDefaultLocale(payload),
        ),
      ],
    },
  })
  return totalDocs > 0
}
