import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type CollectionSlug } from 'payload'

import { subscriptionPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// The template's taxonomy, which the package's generated types, made from
// `payload.config.ts`, do not name.
const CATEGORIES = 'categories' as CollectionSlug

// This app's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The plugin alone, with no other plugin, in an app shaped as Payload's
 * website template is: its auth collection under `users`, the `categories`
 * people subscribe to, and `posts`, which mail and relate to them through
 * their own `categories` field. Shares the package's database with
 * `payload.config.ts` under its own Postgres schema, so the two never push
 * over each other.
 */
export default buildConfig({
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
    },
    {
      slug: 'categories',
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'slug', type: 'text', required: true, unique: true },
      ],
    },
    {
      slug: 'posts',
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'slug', type: 'text', required: true },
        { name: 'content', type: 'richText' },
        {
          name: 'categories',
          type: 'relationship',
          relationTo: CATEGORIES,
          hasMany: true,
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
        process.env.PRAVAHA_SUBSCRIPTION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_subscription',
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
    subscriptionPlugin({
      access: {
        manageIssueRecords: signedIn,
        manageSubscribers: signedIn,
        removeSuppressions: signedIn,
        readIssues: signedIn,
        resendIssues: signedIn,
      },
      collections: [{ slug: 'posts', tagsField: 'categories' }],
      replyTo: 'replies@standalone.test',
      slugMap: { tags: CATEGORIES },
      // A Svix secret is base64 after its prefix, as Resend issues one.
      webhook: { secret: 'whsec_cml2ZXJzaWRlIHN0YW5kYWxvbmUga2V5' },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-subscription-standalone',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
