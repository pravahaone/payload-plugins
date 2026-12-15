import { randomUUID } from 'node:crypto'

import type { SharpCollectionConfig } from '@payloadcms/transformer-sharp'
import {
  createCreatedByField,
  type CollectionBeforeOperationHook,
  type CollectionConfig,
  type SelectFieldSingleValidation,
} from 'payload'

import { getSlug, type ContentSlugMap } from '../../slugs'
import { albumsGroupLabel, tr } from '../../translations/labels'
import {
  canAddPhotos,
  canManageAlbumsField,
  canChangeAlbumPhotos,
  canReadAlbumPhotos,
  accessField,
  canManageAlbumsOrAddPhotosField,
} from './access'
import {
  syncAccessFromAlbum,
  assertCanPublishPhoto,
  setReviewer,
} from './hooks'

/** Who can be recognized in a photo: nobody, adults only, or a child. */
const PEOPLE_IN_PHOTO = ['none', 'adults', 'minors'] as const

/** Where a photo stands: waiting, shown, or kept back. */
const REVIEW_STATUSES = ['pending', 'approved', 'withheld'] as const

/** Field access for a value a hook writes; no request writes it. */
const stampOnly = { create: () => false, update: () => false }

/**
 * How a photo is re-encoded, at most 2560 pixels a side, and the variants
 * a page shows it at.
 */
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

/**
 * The image formats a photo may be, with their file extensions: what sharp
 * decodes and every browser shows.
 */
const PHOTO_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
const PHOTO_MIME_TYPES = Object.keys(PHOTO_EXTENSIONS)

/**
 * Renames an uploaded photo to a random name, since its own may name the
 * people in it and is in every URL the page uses.
 */
const renameUpload: CollectionBeforeOperationHook = ({ args, req }) => {
  if (req.file) {
    // By its type: a name with no dot would otherwise keep itself whole.
    req.file.name = `${randomUUID()}.${PHOTO_EXTENSIONS[req.file.mimetype] ?? 'jpg'}`
  }
  return args
}

/**
 * Validates that a photo is approved only once someone has said who can be
 * recognized in it.
 */
const validateApprovalStatus: SelectFieldSingleValidation = (
  value,
  { data, req },
) =>
  value !== 'approved' || (data as { people?: unknown } | undefined)?.people
    ? true
    : req.t('content:albums.photos.peopleBeforeApproval' as never)

/**
 * Builds the album photos collection: a private upload collection, one
 * document per file, each in one album. Kept apart from the media library,
 * which is public: a photo here is read only through Payload's file route,
 * which checks its `access` on every request. With `albums.transformer`,
 * every original is re-encoded to at most 2560 px without its metadata,
 * with the media library's variants, so a photo renders as any image does.
 *
 * Nothing is shown outside the panel until someone who keeps the albums
 * has approved it, said who can be recognized in it, and the album is
 * published.
 */
export const createAlbumPhotosCollection = ({
  slugMap: slugs,
  staticDir,
}: {
  slugMap: ContentSlugMap
  staticDir?: string
}): CollectionConfig => ({
  slug: slugs.albumPhotos,
  access: {
    create: canAddPhotos,
    delete: canChangeAlbumPhotos,
    read: canReadAlbumPhotos,
    update: canChangeAlbumPhotos,
  },
  admin: {
    defaultColumns: ['filename', 'album', 'review.status', 'access'],
    description: tr('content:albums.photos.collectionDescription'),
    group: albumsGroupLabel,
    useAsTitle: 'filename',
  },
  hooks: {
    beforeChange: [setReviewer, assertCanPublishPhoto, syncAccessFromAlbum],
    beforeOperation: [renameUpload],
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
      relationTo: getSlug(slugs, 'albums'),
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
      relationTo: getSlug(slugs, 'tags'),
    },
    {
      name: 'people',
      type: 'select',
      access: {
        create: canManageAlbumsField,
        read: canManageAlbumsOrAddPhotosField,
        update: canManageAlbumsField,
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
        create: canManageAlbumsField,
        read: canManageAlbumsOrAddPhotosField,
        update: canManageAlbumsField,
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
          validate: validateApprovalStatus,
        },
        {
          name: 'note',
          type: 'text',
          label: tr('content:albums.photos.reviewNote'),
        },
        {
          name: 'by',
          type: 'relationship',
          // Written by `setReviewer` alone: what a request sends is dropped.
          access: stampOnly,
          admin: { readOnly: true },
          // Who reviewed the photo: a stamp, not a record the reviewer holds.
          custom: { excludeFromRecordsRegistry: true },
          label: tr('content:albums.photos.reviewBy'),
          relationTo: getSlug(slugs, 'users'),
        },
        {
          name: 'at',
          type: 'date',
          access: stampOnly,
          admin: {
            date: { pickerAppearance: 'dayAndTime' },
            readOnly: true,
          },
          label: tr('content:albums.photos.reviewAt'),
        },
        {
          // The sentence confirmed when the photo was shown in a published
          // album.
          name: 'consentWording',
          type: 'textarea',
          access: stampOnly,
          admin: { readOnly: true },
          label: tr('content:albums.photos.reviewConsentWording'),
        },
      ],
    },
    {
      name: 'confirmConsent',
      type: 'checkbox',
      admin: {
        description: tr('content:albums.photos.consentDescription'),
        position: 'sidebar',
      },
      label: tr('content:albums.consent.wording'),
      virtual: true,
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
      access: { read: canManageAlbumsOrAddPhotosField },
      admin: { hidden: true, readOnly: true },
      index: true,
    },
    // Who added the photo, for the photographer's rule on their own photos:
    // Payload's authorship stamp, shown to whoever works on albums.
    createCreatedByField({
      overrides: {
        access: { read: canManageAlbumsOrAddPhotosField },
        admin: { hidden: false, position: 'sidebar', readOnly: true },
        label: tr('content:albums.photos.uploadedBy'),
      },
    }),
  ],
  versions: false,
})
