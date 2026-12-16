import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import {
  contentPlugin,
  editorialRecords,
  formBuilder,
  seo,
} from '@pravahaone/payload-content'

import { PUBLICATION_KINDS, publicationPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// The test app's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The plugin in a plain Payload app with its own upload and auth
 * collections and the content plugin, whose tree helpers, meta tab and
 * biographies the plugin needs. It names kinds of its own, turns one kind's
 * ePub off and limits another's to one locale, moves the reader to
 * `/library` and overrides one collection, as an app would. It shares the
 * package's database with `payload.config.ts` under its own Postgres
 * schema, so the two never push over each other.
 */
export default buildConfig({
  collections: [
    {
      slug: 'media',
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'standalone-media') },
    },
    {
      slug: 'users',
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    pool: {
      connectionString:
        process.env.PRAVAHA_PUBLICATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_publication',
    },
    push: true,
    schemaName: 'standalone',
  }),
  editor: lexicalEditor(),
  localization: {
    defaultLocale: 'en',
    locales: ['en', 'es'],
  },
  plugins: [
    contentPlugin({
      access: {
        manageAlbums: signedIn,
        manageHeaderAndFooter: signedIn,
        manageForms: signedIn,
        updateLegalDocuments: signedIn,
        managePages: signedIn,
        managePosts: signedIn,
        manageRedirects: signedIn,
        manageTags: signedIn,
        addPhotos: signedIn,
        publishContent: signedIn,
        manageLegalDocuments: signedIn,
        authorPosts: signedIn,
        reindexSearch: signedIn,
      },
      notify: { legal: () => [] },
    }),
    editorialRecords({ access: { write: signedIn } }),
    formBuilder,
    seo,
    publicationPlugin({
      access: {
        managePublicationFiles: signedIn,
        managePublications: signedIn,
        readRestrictedPublications: signedIn,
        deletePublicationFiles: signedIn,
      },
      basePath: '/library',
      kinds: [
        ...PUBLICATION_KINDS,
        { label: 'Book', value: 'book' },
        { label: 'Course', value: 'course' },
        { label: 'Report', value: 'report' },
      ],
      epub: { course: { locales: ['en'] }, report: false },
      files: { staticDir: path.resolve(dirname, 'standalone-files') },
      overrides: {
        series: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: { ...defaultCollection.admin, group: 'Library' },
        }),
      },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-publication-standalone',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is started
    // by the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
