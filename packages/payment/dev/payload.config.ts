import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'

import { paymentPlugin } from '../src'
import { stripeAdapter, stripeBankFeed } from '../src/stripe'
import { EXAMPLE_BANK } from './bank'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The email domain of the dev app's staff, who hold both permissions; its
 * bookkeepers, at `BOOKS_DOMAIN`, only reconcile payments.
 */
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
 * The app the plugin is developed and its types generated against, with the
 * messaging plugin. The app brings its accounts and an uploads collection.
 * The schema comes from Payload's dev push into the package's own database,
 * so a new one needs nothing but to exist. The Stripe keys are fakes the
 * test suites never reach.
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
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_PAYMENT_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_payment',
    },
    push: true,
  }),
  localization: { defaultLocale: 'en', locales: ['en', 'es'] },
  plugins: [
    // Email with no transport: a test suite that reads email sets where it
    // goes on the options it finds on the config.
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
      // The ways a member may report paying by.
      waysToPay: [
        { handle: 'pay@example.org', method: 'zelle' },
        {
          method: 'check',
          offeredFor: ['bookings'],
          payee: 'Example Organization',
        },
      ],
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-payment-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // a package's types resolve inside it. Nothing under `src/` imports the
    // file, so an app's program never sees it and its own augmentation
    // stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
