import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import { translatePlugin } from '../src'
import { fakeProvider } from './provider'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The app the plugin is developed and its types generated against, with its
 * own accounts, and a localized collection and global with drafts, the
 * collection translated on publish. The schema comes from Payload's dev
 * push into the package's own database, so a new one needs nothing but to
 * exist.
 */
export default buildConfig({
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [{ name: 'editor', type: 'checkbox' }],
    },
    {
      slug: 'notes',
      access: {
        update: ({ req }) =>
          Boolean((req.user as { editor?: boolean } | null)?.editor),
      },
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'body', type: 'textarea', localized: true },
        // Rows shared by every locale, each with a heading per locale.
        {
          name: 'sections',
          type: 'array',
          fields: [{ name: 'heading', type: 'text', localized: true }],
        },
      ],
      versions: { drafts: true },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_TRANSLATE_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_translate',
    },
    push: true,
  }),
  editor: lexicalEditor(),
  globals: [
    {
      slug: 'banner',
      fields: [{ name: 'message', type: 'text', localized: true }],
      versions: { drafts: true },
    },
  ],
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: ['en', 'es', 'fr'],
  },
  plugins: [
    translatePlugin({
      collections: { notes: { requiresPublished: true } },
      globals: { banner: {} },
      provider: fakeProvider(),
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-translate-dev',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`; nothing under
    // `src/` imports it, so an app's program never sees it.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
