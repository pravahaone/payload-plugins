import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

import { profilePlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// Staff, in this config: every signed-in account.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The plugin alone, in an app of its own: no other plugin, no environment
 * variable, one option. Shares the package's database with
 * `payload.config.ts` under its own Postgres schema, so the two shapes never
 * push over each other. One collection is overridden, the way an app would.
 */
export default buildConfig({
  serverURL: 'http://localhost:3000',
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_PROFILE_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_profile',
    },
    push: true,
    schemaName: 'standalone',
  }),
  plugins: [
    profilePlugin({
      documents: {
        staticDir: path.resolve(dirname, 'private-uploads/documents'),
      },
      access: {
        manageCredentials: signedIn,
        updateUsers: signedIn,
        eraseUsers: signedIn,
        writeUserRecords: signedIn,
        manageUserRecords: signedIn,
        memorializeUsers: signedIn,
        mergeUsers: signedIn,
        readUsers: signedIn,
        reassignUserRecords: signedIn,
      },
      overrides: {
        userNotes: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: { ...defaultCollection.admin, group: 'Standalone' },
          fields: [
            ...defaultCollection.fields,
            { name: 'appField', type: 'text' },
          ],
          // The app's hook after the plugin's own, as Payload's plugins
          // leave the order to the app.
          hooks: {
            ...defaultCollection.hooks,
            beforeChange: [
              ...(defaultCollection.hooks?.beforeChange ?? []),
              ({ data }) => data,
            ],
          },
        }),
      },
      recovery: { windowDays: 7 },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-profile-standalone',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
