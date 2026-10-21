import type { SharpCollectionConfig } from '@payloadcms/transformer-sharp'
import {
  createCreatedByField,
  type CollectionConfig,
  type SelectFieldSingleValidation,
} from 'payload'

import { slugOf, type ContentSlugs } from '../../slugs'
import { albumsGroupLabel, tr } from '../../translations/labels'
import {
  canAddPhotos,
  manageAlbumsFieldLevel,
  ownPendingPhotosOrAll,
  readsPhotos,
  accessField,
  manageAlbumsOrAddPhotosFieldLevel,
} from './access'
import { copyAlbumAccess, stampReview } from './hooks'

/** Who can be recognized in a photo: nobody, adults only, or a child among them. */
const PEOPLE_IN_PHOTO = ['none', 'adults', 'minors'] as const

/** Where a photo stands: waiting, shown, or kept back. */
const REVIEW_STATUSES = ['pending', 'approved', 'withheld'] as const

/** How a photo is re-encoded, at most 2560 pixels a side, and the variants a page shows it at. */
export const PHOTO_SETTINGS = {
  resizeOptions: {
    fit: 'inside',
    height: 2560,
    width: 2560,
    withoutEnlargement: true,
  },
  variants: [
    { name: 'thumbnail', width: 300 },
    { name: 'square', width: 500, height: 500 },
    { name: 'small', width: 600 },
    { name: 'medium', width: 900 },
    { name: 'large', width: 1400 },
    { name: 'xlarge', width: 1920 },
  ],
} satisfies SharpCollectionConfig

/** The image formats a photo may be: what sharp decodes and every browser shows. */
const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** A photo is approved only once someone has said who can be recognized in it. */
const peopleSaidBeforeApproval: SelectFieldSingleValidation = (
  value,
  { data, req },
) =>
  value !== 'approved' || (data as { people?: unknown } | undefined)?.people
    ? true
    : req.t('content:albums.photos.peopleBeforeApproval' as never)

/**
 * The album photos: a private upload collection, one document per file,
 * each in one album. Never `media`, which the site serves to everyone: a
 * photo here is read only through Payload's file route, which runs the
 * wall on every request. Every original is re-encoded to at most 2560 px
 * without its metadata, and its variants are the media library's, so a
 * photo renders as any image does. Its alt text comes from the alt-text plugin,
 * as the media library's does.
 *
 * Nothing is shown outside the panel until someone who keeps the albums
 * has approved it, said who can be recognized in it, and the album is
 * published.
 */
export const albumPhotos = ({
  slugs,
  staticDir,
}: {
  slugs: ContentSlugs
  staticDir?: string
}): CollectionConfig => ({
  slug: slugs.albumPhotos,
  access: {
    create: canAddPhotos,
    delete: ownPendingPhotosOrAll,
    read: readsPhotos,
    update: ownPendingPhotosOrAll,
  },
  admin: {
    defaultColumns: ['filename', 'album', 'review.status', 'access'],
    description: tr('content:albums.photos.collectionDescription'),
    group: albumsGroupLabel,
    useAsTitle: 'filename',
  },
  hooks: {
    beforeChange: [stampReview, copyAlbumAccess],
  },
  labels: {
    plural: tr('content:albums.photos.plural'),
    singular: tr('content:albums.photos.singular'),
  },
  upload: {
    // Payload's own directory, the slug beside the working directory,
    // unless the app names one; either way outside `public/`.
    ...(staticDir ? { staticDir } : {}),
    adminThumbnail: 'thumbnail',
    focalPoint: true,
    mimeTypes: PHOTO_MIME_TYPES,
    // Never cached: a shared cache would serve the photo to the next reader
    // of the same URL, who may not pass its `access`.
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'private, no-store')
      return headers
    },
  },
  fields: [
    {
      name: 'album',
      type: 'relationship',
      admin: { position: 'sidebar' },
      index: true,
      label: tr('content:albums.photos.album'),
      relationTo: slugOf(slugs, 'albums'),
      required: true,
    },
    {
      name: 'caption',
      type: 'textarea',
      admin: { description: tr('content:albums.photos.captionDescription') },
      label: tr('content:albums.photos.caption'),
      localized: true,
    },
    {
      name: 'tags',
      type: 'relationship',
      admin: {
        description: tr('content:albums.photos.tagsDescription'),
        position: 'sidebar',
      },
      hasMany: true,
      relationTo: slugOf(slugs, 'tags'),
    },
    {
      name: 'people',
      type: 'select',
      access: {
        create: manageAlbumsFieldLevel,
        read: manageAlbumsOrAddPhotosFieldLevel,
        update: manageAlbumsFieldLevel,
      },
      admin: {
        description: tr('content:albums.photos.peopleDescription'),
        position: 'sidebar',
      },
      label: tr('content:albums.photos.people'),
      options: PEOPLE_IN_PHOTO.map((value) => ({
        label: tr(`content:albums.photos.peopleOptions.${value}`),
        value,
      })),
    },
    {
      name: 'review',
      type: 'group',
      access: {
        create: manageAlbumsFieldLevel,
        read: manageAlbumsOrAddPhotosFieldLevel,
        update: manageAlbumsFieldLevel,
      },
      admin: { position: 'sidebar' },
      label: tr('content:albums.photos.review'),
      fields: [
        {
          name: 'status',
          type: 'select',
          defaultValue: 'pending',
          index: true,
          label: tr('content:albums.photos.reviewStatus'),
          options: REVIEW_STATUSES.map((value) => ({
            label: tr(`content:albums.photos.reviewStatuses.${value}`),
            value,
          })),
          required: true,
          validate: peopleSaidBeforeApproval,
        },
        {
          name: 'note',
          type: 'text',
          label: tr('content:albums.photos.reviewNote'),
        },
        {
          name: 'by',
          type: 'relationship',
          admin: { readOnly: true },
          // Who reviewed the photo: a stamp, not a record the reviewer holds.
          custom: { excludeFromRecordsRegistry: true },
          label: tr('content:albums.photos.reviewBy'),
          relationTo: slugOf(slugs, 'users'),
        },
        {
          name: 'at',
          type: 'date',
          admin: {
            date: { pickerAppearance: 'dayAndTime' },
            readOnly: true,
          },
          label: tr('content:albums.photos.reviewAt'),
        },
      ],
    },
    accessField({
      description: tr('content:albums.photos.accessDescription'),
      label: tr('content:albums.photos.access'),
    }),
    // The album's `access`, copied while the album is published; empty, and
    // passed by no reader outside the panel, while it is not.
    {
      name: 'albumAccess',
      type: 'text',
      access: { read: manageAlbumsOrAddPhotosFieldLevel },
      admin: { hidden: true, readOnly: true },
      index: true,
    },
    // Who added the photo, for the photographer's rule on their own photos:
    // Payload's authorship stamp, shown to whoever works on albums.
    createCreatedByField({
      overrides: {
        access: { read: manageAlbumsOrAddPhotosFieldLevel },
        admin: { hidden: false, position: 'sidebar', readOnly: true },
        label: tr('content:albums.photos.uploadedBy'),
      },
    }),
  ],
  versions: false,
})
