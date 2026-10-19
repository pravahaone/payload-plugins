import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import { translatePlugin } from '../src'
import { fakeProvider } from './provider'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * What the package develops and generates its types against: a site with
 * its own accounts and a localized collection with drafts, translated on
 * publish. Schema comes from Payload's dev push into a package-specific
 * database, so a fresh one needs nothing but to exist.
 */
export default buildConfig({
  collections: [
    { slug: 'users', auth: true, fields: [] },
    {
      slug: 'notes',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'body', type: 'textarea', localized: true },
      ],
      versions: { drafts: true },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, '../src/migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_TRANSLATE_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_translate',
    },
    push: true,
  }),
  editor: lexicalEditor(),
  localization: { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] },
  plugins: [
    translatePlugin({
      collections: { notes: { requiresPublished: true } },
      provider: fakeProvider(),
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-translate-dev',
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`; nothing under
    // `src/` imports it, so an app's program never sees it.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
