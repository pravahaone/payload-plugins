import { isolateObjectProperty } from 'payload'
import type {
  CheckboxField,
  CollectionBeforeChangeHook,
  CollectionConfig,
  PayloadRequest,
  UploadFieldSingleValidation,
} from 'payload'

import { idOf } from '@pravahaone/shared'

import { publishGated } from '../../access'
import type { ContentSlugs } from '../../slugs'
import { slugOf } from '../../slugs'
import { albumsGroupLabel, tr } from '../../translations/labels'
import type { Album } from '../../types'
import {
  albumPhotosSlugOf,
  canAlbums,
  readsAlbums,
  accessField,
  manageAlbumsOrAddPhotos,
  manageAlbumsOrAddPhotosFieldLevel,
} from './access'
import { propagateAlbumAccess, refuseRemovingFullAlbum } from './hooks'

type Translate = PayloadRequest['t']

/**
 * Returns the sentence a publisher confirms, as the panel words it; stored
 * with every confirmation.
 */
const consentWording = (t: Translate): string =>
  t('content:albums.consent.wording' as never)

/**
 * Returns whether a person is publishing the album, who must answer the
 * publish's checks. A write no person makes, such as a job filling in
 * another locale or a seed, changes no photo and confirms nothing.
 */
const personPublishing = (data: unknown, req: PayloadRequest): boolean =>
  Boolean(req.user) &&
  (data as { _status?: unknown } | undefined)?._status === 'published'

/**
 * Returns how many of the album's approved photos have no alt text in the
 * default locale; 0 where the photos have no `alt` field.
 */
const approvedWithoutAlt = async (
  req: PayloadRequest,
  album: number | string,
): Promise<number> => {
  const photos = req.payload.collections[albumPhotosSlugOf(req)]
  const hasAlt = photos?.config.flattenedFields.some(
    (field) => field.name === 'alt',
  )
  if (!hasAlt) return 0
  const { totalDocs } = await req.payload.count({
    collection: albumPhotosSlugOf(req),
    locale: (req.payload.config.localization
      ? req.payload.config.localization.defaultLocale
      : undefined) as never,
    overrideAccess: true,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    where: {
      and: [
        { album: { equals: album } },
        { 'review.status': { equals: 'approved' } },
        { or: [{ alt: { exists: false } }, { alt: { equals: '' } }] },
      ],
    },
  })
  return totalDocs
}

/**
 * The consent box a publisher ticks at every publish of an album,
 * confirming that the people in its photos agreed to be shown; `consent`
 * stores who, when and the sentence, never a bare flag. Publishing also
 * waits for alt text on every approved photo in the default locale.
 */
const confirmConsent: CheckboxField = {
  name: 'confirmConsent',
  type: 'checkbox',
  admin: {
    description: tr('content:albums.consent.description'),
    position: 'sidebar',
    readOnly: false,
  },
  label: tr('content:albums.consent.wording'),
  validate: async (value, { data, id, req }) => {
    if (!personPublishing(data, req)) return true
    if (value !== true) return req.t('content:albums.consent.required' as never)
    const missing = id ? await approvedWithoutAlt(req, id) : 0
    return missing === 0
      ? true
      : req.t(
          'content:albums.consent.altMissing' as never,
          {
            count: missing,
          } as never,
        )
  },
  virtual: true,
}

/** Sets who confirmed, when, and what they confirmed, at the last publish. */
const stampConsent: CollectionBeforeChangeHook<Album> = ({ data, req }) => {
  if (!personPublishing(data, req) || data.confirmConsent !== true) {
    return data
  }
  data.consent = {
    at: new Date().toISOString(),
    by: req.user?.id ?? null,
    wording: consentWording(req.t),
  }
  return data
}

/**
 * A public album's cover is shown to everyone, so it must be one of its
 * own photos that everyone may see: approved and public. Asked when the
 * album is published.
 */
const coverFitsAccess: UploadFieldSingleValidation = async (
  value,
  { data, id, req },
) => {
  const album = data as { access?: unknown } | undefined
  if (!personPublishing(data, req) || album?.access !== 'public') return true
  const cover = idOf(value)
  if (!cover) return req.t('content:albums.coverRequired' as never)
  const photo = (await req.payload.db.findOne({
    collection: albumPhotosSlugOf(req),
    req,
    where: { id: { equals: cover } },
  })) as {
    access?: string
    album?: unknown
    review?: { status?: string }
  } | null
  const fits =
    photo &&
    idOf(photo.album) === id &&
    photo.access === 'public' &&
    photo.review?.status === 'approved'
  return fits ? true : req.t('content:albums.coverNotPublic' as never)
}

/**
 * An album: a published set of photos under one wall, perhaps of an event
 * (the reservation module adds `event`) or a place (the location module
 * adds `location` where the site lists albums). What it is about is
 * its tags, as a post's is, so one subject can gather photos across
 * albums in a listing. Its photos are its own, one album each, in the
 * order its keeper drags them.
 */
export const albums = (slugs: ContentSlugs): CollectionConfig => ({
  slug: slugs.albums,
  access: {
    // Publishing an album, and changing or removing a published one, is
    // `publishContent`'s.
    ...publishGated(canAlbums),
    read: readsAlbums,
    // A version from before the album was walled is still public under
    // `read`'s rule: past versions are for whoever works on the albums.
    readVersions: ({ req }) => manageAlbumsOrAddPhotos(req),
  },
  admin: {
    defaultColumns: ['title', 'date', 'access', '_status', 'updatedAt'],
    description: tr('content:albums.collectionDescription'),
    group: albumsGroupLabel,
    useAsTitle: 'title',
  },
  defaultSort: '-date',
  hooks: {
    afterChange: [propagateAlbumAccess],
    beforeChange: [stampConsent],
    beforeDelete: [refuseRemovingFullAlbum],
  },
  labels: {
    plural: tr('content:albums.plural'),
    singular: tr('content:albums.singular'),
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: tr('content:albums.title'),
      localized: true,
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      admin: { description: tr('content:albums.descriptionDescription') },
      label: tr('content:albums.description'),
      localized: true,
    },
    {
      name: 'photos',
      type: 'join',
      admin: {
        defaultColumns: ['filename', 'review.status', 'access', 'people'],
        description: tr('content:albums.photosDescription'),
      },
      collection: slugOf(slugs, 'albumPhotos'),
      defaultLimit: 50,
      label: tr('content:albums.photos.plural'),
      on: 'album',
      orderable: true,
    },
    accessField({
      description: tr('content:albums.accessDescription'),
      label: tr('content:albums.access'),
    }),
    confirmConsent,
    {
      name: 'consent',
      type: 'group',
      // Written by `stampConsent` alone: what a request sends is dropped.
      access: {
        create: () => false,
        read: manageAlbumsOrAddPhotosFieldLevel,
        update: () => false,
      },
      admin: {
        description: tr('content:albums.consent.storedDescription'),
        position: 'sidebar',
        readOnly: true,
      },
      label: tr('content:albums.consent.stored'),
      fields: [
        {
          name: 'by',
          type: 'relationship',
          // Who recorded the consent: a stamp, not a record they hold.
          custom: { excludeFromRecordsRegistry: true },
          label: tr('content:albums.consent.by'),
          relationTo: slugOf(slugs, 'users'),
        },
        {
          name: 'at',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime' } },
          label: tr('content:albums.consent.at'),
        },
        {
          name: 'wording',
          type: 'textarea',
          label: tr('content:albums.consent.storedWording'),
        },
      ],
    },
    {
      name: 'cover',
      type: 'upload',
      admin: {
        description: tr('content:albums.coverDescription'),
        position: 'sidebar',
      },
      filterOptions: ({ id }) => ({ album: { equals: id } }),
      label: tr('content:albums.cover'),
      relationTo: slugOf(slugs, 'albumPhotos'),
      validate: coverFitsAccess,
    },
    {
      name: 'date',
      type: 'date',
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description: tr('content:albums.dateDescription'),
        position: 'sidebar',
      },
      index: true,
      label: tr('content:albums.date'),
    },
    {
      name: 'tags',
      type: 'relationship',
      admin: { position: 'sidebar' },
      hasMany: true,
      relationTo: slugOf(slugs, 'tags'),
    },
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
  ],
  versions: {
    drafts: true,
    maxPerDoc: 20,
  },
})
