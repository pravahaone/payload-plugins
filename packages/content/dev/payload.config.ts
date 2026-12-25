import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { sharpTransformer } from '@payloadcms/transformer-sharp'
import { buildConfig, type PayloadRequest } from 'payload'

import {
  content,
  searchIndex,
  type ContentAccess,
  type LegalPolicy,
} from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

type Permission = keyof ContentAccess

/**
 * The dev app's roles, each with the permissions it grants; `superuser`
 * holds every permission.
 */
const ROLES: Readonly<Record<string, readonly Permission[]>> = {
  'content:administrator': [
    'manageAlbums',
    'manageHeaderAndFooter',
    'manageForms',
    'updateLegalDocuments',
    'managePages',
    'managePosts',
    'manageRedirects',
    'manageTags',
    'publishContent',
    'authorPosts',
  ],
  // Keeps the albums and publishes none: a holder of `publishContent` does.
  'content:album-manager': ['manageAlbums'],
  'content:author': ['authorPosts'],
  'content:editor': [
    'manageAlbums',
    'managePages',
    'managePosts',
    'manageTags',
    'publishContent',
    'authorPosts',
  ],
  // Keeps the legal text and which documents exist, and publishes none.
  'content:legal-manager': ['updateLegalDocuments', 'manageLegalDocuments'],
  // Keeps pages and publishes none: a holder of `publishContent` does.
  'content:page-manager': ['managePages'],
  'content:photographer': ['addPhotos'],
  // Keeps every post and no page, and publishes none.
  'content:post-manager': ['managePosts'],
}
const SUPERUSER = 'superuser'
/** The audience an album's `access` may name, and the role that is in it. */
const VOLUNTEERS = { key: 'devsite.volunteers', label: 'Volunteers' }
const VOLUNTEER = 'devsite:volunteer'

/** Returns the roles a user holds, from its grants. */
const getRoles = (user: unknown): string[] =>
  ((user as { grants?: { role?: string }[] } | null)?.grants ?? []).flatMap(
    ({ role }) => (role ? [role] : []),
  )

const decides =
  (permission: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    getRoles(req.user).some(
      (role) => role === SUPERUSER || ROLES[role]?.includes(permission),
    )

const PERMISSIONS: readonly Permission[] = [
  'manageAlbums',
  'manageHeaderAndFooter',
  'manageForms',
  'updateLegalDocuments',
  'managePages',
  'managePosts',
  'manageRedirects',
  'manageTags',
  'addPhotos',
  'publishContent',
  'manageLegalDocuments',
  'authorPosts',
  'reindexSearch',
]

/**
 * The dev app's legal policy: one value and one feature a legal document
 * may state, read from the environment so a test can change them.
 */
const POLICY: ReturnType<LegalPolicy> = {
  features: new Map([
    [
      'devsiteMailing',
      {
        label: 'The dev site’s mailing',
        on: () => process.env.DEVSITE_MAILING === 'on',
      },
    ],
  ]),
  values: new Map([
    [
      'devsiteWindowDays',
      {
        label: 'Days the dev site keeps a closed thing',
        read: () => {
          if (process.env.DEVSITE_WINDOW_DAYS === 'unreadable') {
            throw new Error('the dev site’s setting cannot be read')
          }
          return process.env.DEVSITE_WINDOW_DAYS ?? '30'
        },
      },
    ],
  ]),
}

/**
 * The dev app: the plugin with the plugins `content()` adds, which the
 * package is developed and its types generated against. The app brings its
 * users, whose grants name the roles above, and its media; it passes its
 * legal policy, its audience and who is told of a legal change. The schema
 * comes from Payload's dev push into a database of the package's own, so a
 * new database needs nothing but to exist.
 */
export default buildConfig({
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [
        { name: 'name', type: 'text' },
        {
          name: 'grants',
          type: 'array',
          fields: [
            { name: 'role', type: 'text', required: true },
            { name: 'note', type: 'text' },
          ],
        },
      ],
    },
    // The media library as the sections read it: an image's description,
    // its caption, the placeholder shown while it loads, the brightness a
    // hero's text is set against, and its variants.
    {
      slug: 'media',
      // The app's media is public.
      access: { read: () => true },
      fields: [
        { name: 'alt', type: 'text', localized: true },
        { name: 'caption', type: 'richText' },
        { name: 'blurDataURL', type: 'text' },
        { name: 'luminance', type: 'json' },
      ],
      upload: { staticDir: path.resolve(dirname, 'media') },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_CONTENT_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_content',
    },
    push: true,
  }),
  editor: lexicalEditor(),
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: [
      { code: 'en', label: 'English' },
      { code: 'es', label: 'Español' },
    ],
  },
  plugins: [
    ...content({
      access: {
        ...(Object.fromEntries(
          PERMISSIONS.map((permission) => [permission, decides(permission)]),
        ) as ContentAccess),
        audiences: () => [VOLUNTEERS],
        inAudience: ({ audience, req }) =>
          audience === VOLUNTEERS.key && getRoles(req.user).includes(VOLUNTEER),
      },
      albums: { staticDir: path.resolve(dirname, 'album-photos') },
      // Both kinds of name, so the types carry both fields.
      byline: { posts: 'mixed' },
      footnotes: true,
      glossary: true,
      legal: { policy: () => POLICY },
      // Two languages a name or a quote may be marked in, so the types
      // carry both fields.
      records: {
        languages: [
          { label: 'Bengali', value: 'bn' },
          { label: 'Hindi', value: 'hi' },
        ],
      },
      notify: {
        legal: async ({ payload }) => {
          const keepers = Object.keys(ROLES).filter((role) =>
            ROLES[role]!.includes('updateLegalDocuments'),
          )
          const { docs } = await payload.find({
            collection: 'users',
            depth: 0,
            overrideAccess: true,
            pagination: false,
            where: { 'grants.role': { in: [SUPERUSER, ...keepers] } },
          })
          return docs.map(({ email }) => email)
        },
      },
    }),
    // A photo's description (`alt`), as an alt-text plugin adds to an app's
    // images.
    (config) => ({
      ...config,
      collections: config.collections?.map((collection) =>
        collection.slug === 'album-photos'
          ? {
              ...collection,
              fields: [
                ...collection.fields,
                { name: 'alt', type: 'text', localized: true },
              ],
            }
          : collection,
      ),
    }),
    searchIndex,
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-content-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  upload: {
    transformers: [
      sharpTransformer({
        collections: {
          media: {
            variants: [
              { name: 'thumbnail', width: 300 },
              { name: 'square', width: 500, height: 500 },
              { name: 'small', width: 600 },
              { name: 'medium', width: 900 },
              { name: 'large', width: 1400 },
              { name: 'xlarge', width: 1920 },
              { name: 'og', width: 1200, height: 630 },
            ],
          },
        },
        slug: 'dev-media',
      }),
    ],
  },
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so an app's program never sees it and
    // the app's own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
