import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'

import { paymentPlugin } from '../src'
import { stripeAdapter, stripeBankFeed } from '../src/stripe'
import { EXAMPLE_BANK } from './bank'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** This site's staff are its accounts at its own domain; its bookkeepers, at theirs, work the inbox and no more. */
export const STAFF_DOMAIN = '@staff.example'
export const BOOKS_DOMAIN = '@books.example'
const at =
  (...domains: string[]) =>
  ({ req }: { req: { user?: unknown } }): boolean => {
    const email = (req.user as { email?: unknown } | null)?.email
    return (
      typeof email === 'string' &&
      domains.some((domain) => email.endsWith(domain))
    )
  }

/**
 * The plugin with delivery, in a site that is not Pravaha: what the package
 * develops and generates its types against. The site brings its accounts
 * and the uploads a code to scan is; staff decide both permissions and
 * bookkeepers work the inbox. The platform's part is core's suite's. Schema
 * comes from Payload's dev push into a package-specific database, so a
 * fresh one needs nothing but to exist. The processor is a fake the suite
 * never reaches.
 */
export default buildConfig({
  collections: [
    {
      slug: 'users',
      auth: true,
      // `erasedAt` as an account plugin writes it on erasure.
      fields: [
        { name: 'name', type: 'text' },
        { name: 'erasedAt', type: 'date' },
      ],
    },
    {
      slug: 'media',
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'media') },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, '../src/migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_PAYMENT_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_payment',
    },
    push: true,
  }),
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
    // Delivery, with nothing to deliver through: a suite that reads mail
    // names the sink on the options it finds on the config.
    messagingPlugin({ site: { name: 'Example Organization' } }),
    paymentPlugin({
      access: {
        managePaymentInstructions: at(STAFF_DOMAIN),
        reconcilePayments: at(STAFF_DOMAIN, BOOKS_DOMAIN),
      },
      bank: {
        feed: stripeBankFeed({ profile: EXAMPLE_BANK }),
        profiles: [EXAMPLE_BANK],
      },
      processors: [
        stripeAdapter({
          secretKey: 'sk_test_fake',
          webhookSecret: 'whsec_fake',
        }),
      ],
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-payment-dev',
  serverURL: 'http://localhost:3000',
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // a package's types resolve inside it. Nothing under `src/` imports the
    // file, so an app's program never sees it and its own augmentation
    // stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
