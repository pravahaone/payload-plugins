import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import { translatePlugin } from '../src'
import { fakeProvider } from './provider'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The plugin in a plain Payload app that names its own localized
 * collections and global and brings its own provider. The `articles`
 * collection has one of every shape `buildTranslationSchema` reads: a plain
 * field, one that is not localized, a shared group and array with localized
 * fields inside, a localized array stored whole, a named tab, and rich text
 * embedding a block with a localized field. It shares the package's
 * database with `payload.config.ts` under its own Postgres schema, so the
 * two never push over each other.
 */
export default buildConfig({
  collections: [
    { slug: 'users', auth: true, fields: [] },
    {
      slug: 'notices',
      fields: [{ name: 'text', type: 'text', localized: true }],
      versions: false,
    },
    {
      slug: 'articles',
      fields: [
        { name: 'title', type: 'text', localized: true },
        { name: 'summary', type: 'textarea', localized: true },
        { name: 'reference', type: 'text' },
        {
          name: 'meta',
          type: 'group',
          fields: [
            { name: 'caption', type: 'text', localized: true },
            { name: 'code', type: 'text' },
          ],
        },
        {
          name: 'links',
          type: 'array',
          fields: [
            { name: 'label', type: 'text', localized: true },
            { name: 'url', type: 'text' },
          ],
        },
        // Stored once per locale, so filled whole; the leaf still says it
        // is text to translate.
        {
          name: 'tags',
          type: 'array',
          localized: true,
          fields: [{ name: 'word', type: 'text', localized: true }],
        },
        {
          type: 'tabs',
          tabs: [
            {
              name: 'extra',
              fields: [{ name: 'note', type: 'text', localized: true }],
            },
          ],
        },
        {
          name: 'body',
          type: 'richText',
          localized: true,
          editor: lexicalEditor({
            features: ({ defaultFeatures }) => [
              ...defaultFeatures,
              BlocksFeature({
                blocks: [
                  {
                    slug: 'aside',
                    fields: [
                      { name: 'heading', type: 'text', localized: true },
                      { name: 'anchor', type: 'text' },
                    ],
                  },
                ],
              }),
            ],
          }),
        },
      ],
      versions: false,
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
    schemaName: 'standalone',
  }),
  globals: [
    {
      slug: 'banner',
      fields: [{ name: 'message', type: 'text', localized: true }],
      versions: false,
    },
  ],
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: ['en', 'fr'],
  },
  plugins: [
    translatePlugin({
      collections: { articles: {}, notices: { translate: false } },
      globals: { banner: {} },
      provider: fakeProvider(),
    }),
  ],
  secret: 'standalone',
  telemetry: false,
  typescript: { outputFile: path.resolve(dirname, 'standalone-types.ts') },
})
