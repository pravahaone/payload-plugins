import type { FlattenedJoinField, Payload, TypedLocale, Where } from 'payload'

import { publishedWhere } from '@pravahaone/shared/payload'

import {
  albumPhotosSlugOf,
  albumsSlugOf,
  manageAlbumsOrAddPhotos,
} from '../collections/albums/access'
import { defaultLocaleOf } from '../locales'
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

const asReader = ({ locale, payload, user }: AlbumReader) => ({
  draft: false,
  fallbackLocale: defaultLocaleOf(payload) as TypedLocale,
  locale: locale as TypedLocale,
  overrideAccess: false,
  user,
})

/**
 * Published, whoever reads. Whoever works on the albums may read drafts,
 * and the site shows none.
 */
const publishedAlbums = ({ locale, payload }: AlbumReader): Where =>
  publishedWhere(payload, albumsSlugOf({ payload }), locale)

/**
 * Approved, whoever reads. Anyone outside the panel is held to it by the
 * photos' read rule; whoever works on the albums reads every photo, and
 * the site shows them what it shows everyone.
 */
const approvedFor = (reader: AlbumReader): Where[] =>
  manageAlbumsOrAddPhotos({
    payload: reader.payload,
    user: reader.user ?? null,
  })
    ? [{ 'review.status': { equals: 'approved' } }]
    : []

/** Returns the order an editor dragged an album's photos into: the join's. */
const photoOrder = (payload: Payload): string | undefined => {
  const join = payload.collections[
    albumsSlugOf({ payload })
  ]?.config.flattenedFields.find((field) => field.name === 'photos') as
    | FlattenedJoinField
    | undefined
  return typeof join?.defaultSort === 'string' ? join.defaultSort : undefined
}

/** Returns the published albums the reader may see, newest first. */
export const readAlbums = async (
  reader: AlbumReader,
  { limit = 60, where }: { limit?: number; where?: Where } = {},
): Promise<Album[]> => {
  const { docs } = await reader.payload.find({
    collection: albumsSlugOf(reader),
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

/** One album and the photos of it the reader may see. */
export type AlbumView = {
  album: Album
  /**
   * Whether the album holds approved photos a signed-in reader might see
   * and this one, signed out, does not. Their number is not said.
   */
  morePhotosSignedIn: boolean
  photos: AlbumPhoto[]
}

/** An album by its slug, with its photos in order; nothing where the reader may not see it. */
export const readAlbum = async (
  reader: AlbumReader,
  slug: string,
): Promise<AlbumView | null> => {
  const { payload, user } = reader
  const { docs } = await payload.find({
    collection: albumsSlugOf({ payload }),
    ...asReader(reader),
    depth: 1,
    joins: false,
    limit: 1,
    pagination: false,
    where: { and: [{ slug: { equals: slug } }, publishedAlbums(reader)] },
  })
  const album = docs[0] as Album | undefined
  if (!album) return null

  const { docs: photos } = await payload.find({
    collection: albumPhotosSlugOf({ payload }),
    ...asReader(reader),
    depth: 0,
    limit: 1000,
    pagination: false,
    ...(photoOrder(payload) ? { sort: photoOrder(payload) } : {}),
    where: { and: [{ album: { equals: album.id } }, ...approvedFor(reader)] },
  })

  let morePhotosSignedIn = false
  if (!user) {
    const { totalDocs } = await payload.count({
      collection: albumPhotosSlugOf({ payload }),
      overrideAccess: true,
      where: {
        and: [
          { album: { equals: album.id } },
          { 'review.status': { equals: 'approved' } },
        ],
      },
    })
    morePhotosSignedIn = totalDocs > photos.length
  }
  return { album, morePhotosSignedIn, photos: photos as AlbumPhoto[] }
}

/**
 * Returns whether a published album is at the slug for someone who signs
 * in, so a signed-out reader of an album behind sign-in is asked to sign in
 * rather than shown nothing. Its title is not read.
 */
export const albumAwaitsSignIn = async (
  payload: Payload,
  slug: string,
): Promise<boolean> => {
  const { totalDocs } = await payload.count({
    collection: albumsSlugOf({ payload }),
    overrideAccess: true,
    where: {
      and: [
        { slug: { equals: slug } },
        publishedWhere(
          payload,
          albumsSlugOf({ payload }),
          defaultLocaleOf(payload),
        ),
      ],
    },
  })
  return totalDocs > 0
}
