import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { en } from '@payloadcms/translations/languages/en'
import { es } from '@payloadcms/translations/languages/es'
import { buildConfig } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'

import { profilePlugin } from '../src'
import { termsInForce } from './terms-in-force'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The email domain of this config's staff: the accounts at it hold every
 * permission.
 */
export const STAFF_DOMAIN = '@staff.example'
const isStaff = ({ req }: { req: { user?: unknown } }) =>
  (
    (req.user as { email?: unknown } | null)?.email as string | undefined
  )?.endsWith(STAFF_DOMAIN) ?? false

/**
 * The plugin with the messaging plugin, in an app of its own: the config the
 * package is developed and its types generated against. The schema comes
 * from Payload's dev push into a database of the package's own, so a fresh
 * one needs nothing but to exist.
 */
export default buildConfig({
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_PROFILE_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_profile',
    },
    push: true,
  }),
  // A second language, so the suite reads Better Auth's errors in it.
  i18n: { supportedLanguages: { en, es } },
  localization: {
    defaultLocale: 'en',
    locales: ['en', 'es'],
  },
  plugins: [
    // Delivery, with nothing to deliver through: a suite that reads mail
    // names the sink on the options it finds on the config.
    messagingPlugin({
      site: { name: 'Example Organization' },
    }),
    profilePlugin({
      currentTermsVersion: () => Promise.resolve(termsInForce.current),
      documents: {
        staticDir: path.resolve(dirname, 'private-uploads/documents'),
      },
      access: {
        manageCredentials: isStaff,
        updateUsers: isStaff,
        eraseUsers: isStaff,
        writeUserRecords: isStaff,
        manageUserRecords: isStaff,
        memorializeUsers: isStaff,
        mergeUsers: isStaff,
        readUsers: isStaff,
        reassignUserRecords: isStaff,
      },
      auth: { baseUrl: 'http://localhost:3000' },
      // Never called: a sign-in or a link starts at Google, which a test
      // does not follow.
      social: {
        google: { clientId: 'dev-client', clientSecret: 'dev-secret' },
      },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-profile-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing under
    // `src/` imports the file, so an app's program never sees it and its
    // own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
