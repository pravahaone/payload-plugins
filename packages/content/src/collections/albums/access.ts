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

import { can, canFieldLevel, hasAnyPermission, published } from '../../access'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
  type SelectLabel,
} from '../../blocks/listing/select'
import { contentOptions, contentSlugsOf, type Audience } from '../../options'
import { slugOf } from '../../slugs'

type Reader = Pick<PayloadRequest, 'payload' | 'user'>

/**
 * The wall value that stands for the audience of capability `key`:
 * a search-index row carries its source's walls, so every walling module's
 * values share one namespace, an audience's under the `audience:` prefix.
 */
const audienceAccessValue = (key: string): string => `audience:${key}`

/** The wall values to choose between: `public` (anyone), `member` (signed in) and each audience's. */
const accessValues = (audiences: readonly Audience[]): string[] => [
  'public',
  'member',
  ...audiences.map(({ key }) => audienceAccessValue(key)),
]

/** The albums' slug in the request's config, typed as its default. */
export const albumsSlugOf = (req: Pick<PayloadRequest, 'payload'>) =>
  slugOf(contentSlugsOf(req.payload), 'albums')

/** The album photos' slug in the request's config, typed as its default. */
export const albumPhotosSlugOf = (req: Pick<PayloadRequest, 'payload'>) =>
  slugOf(contentSlugsOf(req.payload), 'albumPhotos')

/**
 * The wall values the request's reader passes besides everyone's `public`: `member` for anyone signed in, and the audiences the site
 * says they are in.
 */
export const accessValuesPassedBeyondPublic = (req: Reader): string[] => {
  if (!req.user) return []
  const { access } = contentOptions(req.payload.config)
  const inAudience = ({ key }: Audience): boolean => {
    const answer: unknown = access.inAudience({ audience: key, req })
    if (typeof answer === 'boolean') return answer
    throw new Error(
      `content: \`inAudience\` (${key}) answered ${answer instanceof Promise ? 'a promise' : typeof answer}; a permission answers true or false at once.`,
    )
  }
  return [
    'member',
    ...access
      .audiences(req.payload.config)
      .filter(inAudience)
      .map(({ key }) => audienceAccessValue(key)),
  ]
}

const accessValuesPassedBy = (req: Reader): string[] => [
  'public',
  ...accessValuesPassedBeyondPublic(req),
]

/** Whoever manages the albums or adds photos to them: they read everything, in the panel. */
export const manageAlbumsOrAddPhotos = (req: Reader): boolean =>
  hasAnyPermission(req, 'manageAlbums', 'addPhotos')

/**
 * An album is read by whoever works on the albums, drafts included, and by
 * anyone else once it is published and they pass its wall.
 */
export const readsAlbums: Access = (args) => {
  if (manageAlbumsOrAddPhotos(args.req)) return true
  return {
    and: [published(args), { access: { in: accessValuesPassedBy(args.req) } }],
  }
}

/**
 * A photo is read by whoever works on the albums, and by anyone else who
 * passes both its album's wall and its own, once it is approved. The
 * album's wall is copied onto the photo only while the album is published,
 * so a photo in an album nobody may see yet matches nobody. Its own wall
 * can only narrow its album's: a reader must pass both.
 */
export const readsPhotos: Access = ({ req }) => {
  if (manageAlbumsOrAddPhotos(req)) return true
  const passes = accessValuesPassedBy(req)
  const visible: Where = {
    and: [
      { albumAccess: { in: passes } },
      { access: { in: passes } },
      { 'review.status': { equals: 'approved' } },
    ],
  }
  return visible
}

/** Albums are made, changed and removed by `manageAlbums`, while each is a draft. */
export const canAlbums = can('manageAlbums')

/** A photo is added by whoever manages the albums or adds photos to them. */
export const canAddPhotos = can('manageAlbums', 'addPhotos')

/**
 * Every photo for `manageAlbums`; for `addPhotos`, the photos
 * one added that are still waiting for review. A `Where`, so a
 * photographer's list narrows rather than refusing.
 */
export const ownPendingPhotosOrAll: Access = ({ req }) => {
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

/** What only whoever manages the albums writes: a wall, a review, who is in a photo. */
export const manageAlbumsFieldLevel: FieldAccess = canFieldLevel('manageAlbums')

/** What only whoever works on the albums reads: who added a photo, who reviewed it, who confirmed. */
export const manageAlbumsOrAddPhotosFieldLevel: FieldAccess = canFieldLevel(
  'manageAlbums',
  'addPhotos',
)

const accessOffered: TextFieldSingleValidation = (value, { req }) =>
  typeof value === 'string' &&
  accessValues(
    contentOptions(req.payload.config).access.audiences(req.payload.config),
  ).includes(value)
    ? true
    : req.t(
        'content:albums.wallUnknown' as never,
        {
          value: String(value),
        } as never,
      )

/**
 * Who may see an album or a photo: `public`, `member`, or an audience,
 * stored as text so that declaring an audience needs no migration. The
 * select is filled once every plugin has run (`completeAccessOptions`), when every
 * audience is declared; a value no longer offered is refused on save. It
 * starts at `member`, so a record nobody thought about stays behind the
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
  access: { create: manageAlbumsFieldLevel, update: manageAlbumsFieldLevel },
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
  validate: accessOffered,
})

/**
 * Fill the wall selects of the albums and their photos with what may be
 * chosen, once every plugin has declared its audiences: `public`,
 * `member`, then each audience by its label.
 */
export const completeAccessOptions = (config: Config): void => {
  const audiences = contentOptions(config).access.audiences(config)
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
        value: audienceAccessValue(key),
      })),
    ],
  }
  const { albumPhotos, albums } = contentSlugsOf(config)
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
