import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type Plugin } from 'payload'

import { subscriptionPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// This app's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user?: unknown } }) => Boolean(req.user)

/**
 * The content plugin, a dev dependency, imported by a name in a variable:
 * its sources are not this package's to type-check.
 */
const CONTENT = '@pravahaone/payload-content'
const { content, searchIndex } = (await import(CONTENT)) as {
  content: (options: {
    access: Record<string, typeof signedIn>
    notify: { legal: () => [] }
  }) => Plugin[]
  searchIndex: Plugin
}

const CONTENT_PERMISSIONS = [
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
] as const

/**
 * The app the integration suite boots to check the plugin against the
 * content plugin: content's posts and tags, and its search index. Shares the
 * package's database with `payload.config.ts` under its own Postgres
 * schema, so the two never push over each other.
 */
export default buildConfig({
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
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
        process.env.PRAVAHA_SUBSCRIPTION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_subscription',
    },
    push: true,
    schemaName: 'content',
  }),
  editor: lexicalEditor(),
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
    ...content({
      access: Object.fromEntries(
        CONTENT_PERMISSIONS.map((permission) => [permission, signedIn]),
      ),
      notify: { legal: () => [] },
    }),
    subscriptionPlugin({
      access: {
        manageIssueRecords: signedIn,
        manageSubscribers: signedIn,
        removeSuppressions: signedIn,
        readIssues: signedIn,
        resendIssues: signedIn,
      },
      collections: ['posts'],
    }),
    searchIndex,
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-subscription-content',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'content-types.ts'),
  },
})
