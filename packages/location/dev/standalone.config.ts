import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import { locationPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// This app's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The plugin alone, in an app of its own without the content plugin: no
 * page builder, no registry, no environment variable. The app brings its
 * own upload collection under its own slug and one collection of its own
 * that takes the `location` relationship; one of the plugin's collections
 * is overridden, the way an app would. Shares the package's database with
 * `payload.config.ts` under its own Postgres schema, so the two shapes never
 * push over each other.
 */
export default buildConfig({
  collections: [
    {
      slug: 'pictures',
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'media') },
    },
    {
      slug: 'notes',
      fields: [{ name: 'title', type: 'text', required: true }],
    },
  ],
  // The app's zone, which a new location starts in.
  admin: { timezones: { defaultTimezone: 'America/New_York' } },
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_LOCATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_location',
    },
    push: true,
    schemaName: 'standalone',
  }),
  editor: lexicalEditor(),
  plugins: [
    locationPlugin({
      // A development key, for this database alone.
      crypto: {
        encryptionKeys: ['pravaha-dev-only-field-encryption-key-0001'],
      },
      access: {
        updateTimezones: signedIn,
        manageActivities: signedIn,
        manageLegalEntities: signedIn,
        manageLocations: signedIn,
      },
      collections: ['notes'],
      overrides: {
        legalEntities: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: { ...defaultCollection.admin, group: 'Standalone' },
          fields: [
            ...defaultCollection.fields,
            { name: 'appField', type: 'text' },
          ],
        }),
      },
      slugMap: { media: 'pictures' },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-location-standalone',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
