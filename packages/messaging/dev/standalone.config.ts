import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

import { messagingPlugin } from '../src'
import { recordingEmailAdapter } from './adapters'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The plugin alone, in an app of its own. The app sets its own `email`
 * adapter and says who its messages come from and how they name the app;
 * it installs no SMS plugin, so `sendSms` refuses. Shares the package's
 * database with `payload.config.ts` under its own Postgres schema, so the
 * two shapes never push over each other.
 */
export default buildConfig({
  collections: [
    { slug: 'users', auth: true, fields: [] },
    // A document a message is about, which says once it has gone out.
    {
      slug: 'notices',
      fields: [{ name: 'noticeSent', type: 'checkbox', defaultValue: false }],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_MESSAGING_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_messaging',
    },
    push: true,
    schemaName: 'standalone',
  }),
  email: recordingEmailAdapter(),
  plugins: [
    messagingPlugin({
      mail: {
        sender: {
          address: 'notices@example.com',
          name: 'Example Organization',
        },
        sink: path.resolve(dirname, '.email-sink-standalone'),
      },
      site: { name: 'Example Organization' },
    }),
  ],
  secret: 'standalone',
  serverURL: 'https://example.com',
  telemetry: false,
  typescript: { outputFile: path.resolve(dirname, 'standalone-types.ts') },
})
