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

import {
  PUBLICATION_KINDS,
  publicationPlugin,
  type PublicationAccess,
} from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

type Permission = keyof PublicationAccess

/**
 * The test app's roles, by the permissions each holds; the superuser holds
 * every one.
 */
const ROLES: Readonly<Record<string, readonly Permission[]>> = {
  // A role an app declares for a group that reads restricted publications.
  'circle:reader': ['readRestrictedPublications'],
  'publication:administrator': [
    'managePublicationFiles',
    'managePublications',
    'readRestrictedPublications',
  ],
}
const SUPERUSER = 'superuser'

/** Returns the roles an account holds, from its grants. */
const getRoles = (user: unknown): string[] =>
  ((user as { grants?: { role?: string }[] } | null)?.grants ?? []).flatMap(
    ({ role }) => (role ? [role] : []),
  )

const decides =
  (permission?: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    getRoles(req.user).some(
      (role) =>
        role === SUPERUSER ||
        (permission !== undefined && ROLES[role]?.includes(permission)),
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
 * The app the plugin is developed and its types generated against, with the
 * content plugin (media, tags, the biographies a byline names). The app
 * brings its accounts, whose grants name the roles above, and its uploads;
 * the superuser manages the content. The schema comes from Payload's dev
 * push into the package's own database, so a new one needs nothing but to
 * exist.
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
    {
      slug: 'media',
      access: { read: () => true },
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'media') },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_PUBLICATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_publication',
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
      access: Object.fromEntries(
        CONTENT_PERMISSIONS.map((permission) => [permission, decides()]),
      ) as ContentAccess,
      notify: { legal: () => [] },
    }),
    publicationPlugin({
      access: {
        managePublicationFiles: decides('managePublicationFiles'),
        managePublications: decides('managePublications'),
        readRestrictedPublications: decides('readRestrictedPublications'),
        deletePublicationFiles: decides('deletePublicationFiles'),
      },
      // Both kinds of name, so the types carry both fields.
      byline: { entries: 'mixed', publications: 'mixed' },
      files: { staticDir: path.resolve(dirname, 'files') },
      kinds: [
        ...PUBLICATION_KINDS,
        { label: 'Book', numbered: true, value: 'book' },
      ],
    }),
    searchIndex,
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-publication-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so an app's program never sees it
    // and its own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
