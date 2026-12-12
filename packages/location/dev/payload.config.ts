import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type PayloadRequest } from 'payload'

import {
  content,
  searchIndex,
  type ContentAccess,
} from '@pravahaone/payload-content'

import { locationPlugin, type LocationAccess } from '../src'
import { locationHeaderBlock } from '../src/blocks/location-header'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** The test app's location role; the superuser holds every permission. */
const ADMINISTRATOR = 'location:administrator'
const SUPERUSER = 'superuser'

/**
 * Returns a permission that answers whether the request's account holds one
 * of `roles`, or the superuser's, by its grants.
 */
const holds =
  (...roles: string[]) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    ((req.user as { grants?: { role?: string }[] } | null)?.grants ?? []).some(
      ({ role }) => role === SUPERUSER || roles.includes(role ?? ''),
    )

const CONTENT_PERMISSIONS: readonly (keyof ContentAccess)[] = [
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
 * The plugin with the content plugin, in an app of its own: the config the
 * package is developed and its types generated against. The app brings its
 * accounts, whose grants name its roles, and its uploads; the superuser
 * keeps the content. The schema comes from Payload's dev push into a
 * database of the package's own, so a fresh one needs nothing but to exist.
 */
export default buildConfig({
  // The app keeps UTC, which Payload's own list of zones does not offer.
  admin: {
    timezones: {
      defaultTimezone: 'UTC',
      supportedTimezones: ({ defaultTimezones }) => [
        ...defaultTimezones,
        { label: 'UTC', value: 'UTC' },
      ],
    },
  },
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
    {
      slug: 'media',
      access: { read: () => true },
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'media') },
    },
    // A page whose layout shows a location in the plugin's header block.
    {
      slug: 'landing-pages',
      fields: [
        { name: 'layout', type: 'blocks', blocks: [locationHeaderBlock] },
      ],
    },
    // Stock kept per location, in rows: a required location inside an array.
    {
      slug: 'stock-counts',
      fields: [
        {
          name: 'rows',
          type: 'array',
          fields: [
            {
              name: 'location',
              type: 'relationship',
              relationTo: 'locations',
              required: true,
            },
          ],
        },
      ],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, '../src/migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_LOCATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_location',
    },
    push: true,
  }),
  editor: lexicalEditor(),
  // A global with drafts whose rows each name a location.
  globals: [
    {
      slug: 'branch-links',
      fields: [
        {
          name: 'links',
          type: 'array',
          fields: [
            {
              name: 'location',
              type: 'relationship',
              relationTo: 'locations',
              required: true,
            },
          ],
        },
      ],
      versions: { drafts: true },
    },
  ],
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
      access: Object.fromEntries(
        CONTENT_PERMISSIONS.map((permission) => [permission, holds()]),
      ) as ContentAccess,
      notify: { legal: () => [] },
    }),
    // `tree` mode, the richer of the two: the landing-slug rule
    // and the footer's "has a page" are exercised here; `module` mode is
    // the reference app's and is proved there.
    locationPlugin({
      // A development key, for this database alone.
      crypto: {
        encryptionKeys: ['pravaha-dev-only-field-encryption-key-0001'],
      },
      access: {
        updateTimeZones: holds(),
        manageActivities: holds(ADMINISTRATOR),
        manageLegalEntities: holds(ADMINISTRATOR),
        manageLocations: holds(ADMINISTRATOR),
      } satisfies LocationAccess,
      collections: ['pages', 'posts'],
      pages: 'tree',
    }),
    // The content module's code reads the index.
    searchIndex,
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-location-dev',
  serverURL: 'http://localhost:3000',
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so a site's program never sees it
    // and its own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
