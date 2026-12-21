import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { smsPlugin } from '@elghaied/payload-plugin-sms'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

import { messagingPlugin } from '../src'
import { recordingBulk, recordingEmailAdapter, recordingSms } from './adapters'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The plugin with every delivery it offers, in an app of its own: the app's
 * `email` wrapped with the sender it names, a bulk mailer, and the SMS plugin
 * over a gateway as an app installs it, each recording rather than sending.
 * The config the package is developed and its types generated against. The
 * schema comes from Payload's dev push into a database of the package's own,
 * so a fresh one needs nothing but to exist.
 */
export default buildConfig({
  // An upload collection, as an app whose mail places images has one.
  collections: [
    { slug: 'users', auth: true, fields: [] },
    { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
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
  }),
  email: recordingEmailAdapter(),
  plugins: [
    messagingPlugin({
      mail: {
        bulk: recordingBulk(),
        sender: {
          address: 'hello@example.com',
          name: 'Example Organization',
        },
        sink: path.resolve(dirname, '.email-sink'),
      },
      site: { name: 'Example Organization' },
    }),
    smsPlugin({
      adapter: recordingSms(),
      collections: { logs: false },
      widgets: false,
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-messaging-dev',
  serverURL: 'https://example.com',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`; nothing under
    // `src/` imports it, so an app's program never sees it.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
