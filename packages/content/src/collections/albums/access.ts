import type {
  Access,
  Config,
  FieldAccess,
  PayloadRequest,
  TextField,
  TextFieldSingleValidation,
  Where,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { requirePermissionAnswer } from '@pravahaone/shared/payload'

import { can, canFieldLevel, hasAnyPermission, published } from '../../access'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
  type SelectLabel,
} from '../../blocks/listing/select'
import {
  getContentOptions,
  getContentSlugMap,
  type Audience,
} from '../../options'
import { getSlug } from '../../slugs'

type Reader = Pick<PayloadRequest, 'payload' | 'user'>

/**
 * Returns the `access` value that stands for audience `key`: a search-index
 * row carries its source's access values, so every plugin's values share
 * one namespace, an audience's under the `audience:` prefix.
 */
const getAudienceAccessValue = (key: string): string => `audience:${key}`

/**
 * Returns the `access` values to choose from: `public` (anyone), `member`
 * (signed in) and each audience's.
 */
const getAccessValues = (audiences: readonly Audience[]): string[] => [
  'public',
  'member',
  ...audiences.map(({ key }) => getAudienceAccessValue(key)),
]

/** Returns the albums' slug in the request's config, typed as its default. */
export const getAlbumsSlug = (req: Pick<PayloadRequest, 'payload'>) =>
  getSlug(getContentSlugMap(req.payload), 'albums')

/** Returns the album photos' slug in the request's config, typed as default. */
export const getAlbumPhotosSlug = (req: Pick<PayloadRequest, 'payload'>) =>
  getSlug(getContentSlugMap(req.payload), 'albumPhotos')

/**
 * Returns the `access` values the request's person passes besides
 * `public`: `member` for anyone signed in, and each audience
 * `access.inAudience` puts them in.
 */
export const getPassedAccessValues = (req: Reader): string[] => {
  if (!req.user) return []
  const { access } = getContentOptions(req.payload.config)
  const isInAudience = ({ key }: Audience): boolean =>
    requirePermissionAnswer(
      'content',
      `\`inAudience\` (${key})`,
      access.inAudience({ audience: key, req }),
    )
  return [
    'member',
    ...access
      .audiences(req.payload.config)
      .filter(isInAudience)
      .map(({ key }) => getAudienceAccessValue(key)),
  ]
}

const getAllPassedAccessValues = (req: Reader): string[] => [
  'public',
  ...getPassedAccessValues(req),
]

/**
 * Answers whether the request's person manages albums or adds photos;
 * either reads every album and photo.
 */
export const canManageAlbumsOrAddPhotos = (req: Reader): boolean =>
  hasAnyPermission(req, 'manageAlbums', 'addPhotos')

/**
 * Grants read access to albums: every album, drafts included, to whoever
 * works on them; to anyone else, a published album whose `access` they
 * pass.
 */
export const canReadAlbums: Access = (args) => {
  if (canManageAlbumsOrAddPhotos(args.req)) return true
  return {
    and: [
      published(args),
      { access: { in: getAllPassedAccessValues(args.req) } },
    ],
  }
}

/**
 * Grants read access to album photos: every photo to whoever works on the
 * albums; to anyone else, an approved photo whose album's `access` and own
 * `access` they both pass. The album's value is copied onto the photo
 * (`albumAccess`) only while the album is published, so a photo in an
 * unpublished album matches nobody.
 */
export const canReadAlbumPhotos: Access = ({ req }) => {
  if (canManageAlbumsOrAddPhotos(req)) return true
  const passes = getAllPassedAccessValues(req)
  const visible: Where = {
    and: [
      { albumAccess: { in: passes } },
      { access: { in: passes } },
      { 'review.status': { equals: 'approved' } },
    ],
  }
  return visible
}

/**
 * Answers whether the request's person manages albums (`manageAlbums`),
 * which they create, change and remove while each is a draft.
 */
export const canManageAlbums = can('manageAlbums')

/**
 * Answers whether the request's person may add a photo: `manageAlbums` or
 * `addPhotos`.
 */
export const canAddPhotos = can('manageAlbums', 'addPhotos')

/**
 * Grants write access to album photos: every photo for `manageAlbums`; for
 * `addPhotos`, the photos the person added that still wait for review. A
 * `Where`, so a photographer's list narrows instead of being refused.
 */
export const canChangeAlbumPhotos: Access = ({ req }) => {
  const { user } = req
  if (!user) return false
  if (hasAnyPermission(req, 'manageAlbums')) return true
  if (hasAnyPermission(req, 'addPhotos')) {
    const ownPending: Where = {
      and: [
        { 'createdBy.value': { equals: user.id } },
        { 'review.status': { equals: 'pending' } },
      ],
    }
    return ownPending
  }
  return false
}

/**
 * Grants field access to whoever manages the albums, for what only they
 * write: `access`, a review, who is in a photo.
 */
export const canManageAlbumsField: FieldAccess = canFieldLevel('manageAlbums')

/**
 * Grants field access to whoever works on the albums, for what only they
 * read: who added a photo, who reviewed it, who confirmed.
 */
export const canManageAlbumsOrAddPhotosField: FieldAccess = canFieldLevel(
  'manageAlbums',
  'addPhotos',
)

const validateAccessValue: TextFieldSingleValidation = (value, { req }) =>
  typeof value === 'string' &&
  getAccessValues(
    getContentOptions(req.payload.config).access.audiences(req.payload.config),
  ).includes(value)
    ? true
    : req.t(
        'content:albums.wallUnknown' as never,
        {
          value: String(value),
        } as never,
      )

/**
 * Builds the `access` field of albums and photos: who may see the document,
 * `public`, `member` or an audience, stored as text so that declaring an
 * audience needs no migration. Its select is filled once every plugin has
 * run (`completeAccessOptions`); a value no longer offered is refused on
 * save. It defaults to `member`, so a document nobody set stays behind the
 * sign-in.
 */
export const accessField = ({
  description,
  label,
}: {
  description: NonNullable<TextField['admin']>['description']
  label: TextField['label']
}): TextField => ({
  name: 'access',
  type: 'text',
  access: { create: canManageAlbumsField, update: canManageAlbumsField },
  admin: {
    components: {
      Field: {
        clientProps: { options: { '': [] } } satisfies RegistrySelectProps,
        path: REGISTRY_SELECT,
      },
    },
    description,
    position: 'sidebar',
  },
  defaultValue: 'member',
  index: true,
  label,
  required: true,
  validate: validateAccessValue,
})

/**
 * Fills the `access` selects of albums and their photos once every plugin
 * has declared its audiences: `public`, `member`, then each audience by
 * its label.
 */
export const completeAccessOptions = (config: Config): void => {
  const audiences = getContentOptions(config).access.audiences(config)
  const options: RegistrySelectProps['options'] = {
    '': [
      {
        label: { key: 'content:albums.access.public' } satisfies SelectLabel,
        value: 'public',
      },
      {
        label: { key: 'content:albums.access.member' } satisfies SelectLabel,
        value: 'member',
      },
      ...audiences.map(({ key, label }) => ({
        label,
        value: getAudienceAccessValue(key),
      })),
    ],
  }
  const { albumPhotos, albums } = getContentSlugMap(config)
  for (const collection of config.collections ?? []) {
    if (collection.slug !== albums && collection.slug !== albumPhotos) {
      continue
    }
    const field = collection.fields.find(
      (candidate) => fieldAffectsData(candidate) && candidate.name === 'access',
    ) as TextField | undefined
    const component = field?.admin?.components?.Field
    if (component && typeof component === 'object' && 'path' in component) {
      component.clientProps = { ...component.clientProps, options }
    }
  }
}
