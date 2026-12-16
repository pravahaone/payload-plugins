import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type PayloadRequest } from 'payload'

import {
  locationPlugin,
  getOrganizationIdentity,
} from '@pravahaone/payload-location'
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'
import { createSetPublicIdHook } from '@pravahaone/shared/payload'

import { donationPlugin, type DonationAccess } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** The test app's donation roles; the superuser holds every permission. */
const ADMINISTRATOR = 'donation:administrator'
const RECORDER = 'donation:recorder'
const SUPERUSER = 'superuser'

/**
 * Returns a permission that answers whether the request's account holds one
 * of `roles`, or the superuser's, by its grants.
 */
const holds =
  (...roles: string[]) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    ((req.user as { grants?: { role?: string }[] } | null)?.grants ?? []).some(
      ({ role }) => role === SUPERUSER || roles.includes(role ?? ''),
    )

/**
 * The app the plugin is developed and its types generated against, with the
 * messaging, payment and location plugins. The app brings its accounts, whose
 * grants name the roles above and which carry the public id a checkout sends
 * Stripe, and its uploads. The schema comes from Payload's dev push into the
 * package's own database, so a new one needs nothing but to exist.
 */
export default buildConfig({
  // The app keeps UTC, which Payload's own list of time zones does not offer.
  admin: {
    timezones: {
      defaultTimezone: 'UTC',
      supportedTimezones: ({ defaultTimezones }) => [
        ...defaultTimezones,
        { label: 'UTC', value: 'UTC' },
      ],
    },
  },
  collections: [
    {
      slug: 'users',
      auth: true,
      fields: [
        { name: 'name', type: 'text' },
        { name: 'publicId', type: 'text', index: true },
        // An address its owner has proven, which the payments inbox knows a
        // payer by.
        { name: 'emailVerified', type: 'checkbox' },
        {
          name: 'grants',
          type: 'array',
          fields: [
            { name: 'role', type: 'text', required: true },
            { name: 'note', type: 'text' },
          ],
        },
      ],
      hooks: {
        afterChange: [createSetPublicIdHook({ collection: 'users' })],
      },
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
        process.env.PRAVAHA_DONATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_donation',
    },
    push: true,
  }),
  editor: lexicalEditor(),
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: [
      { code: 'en', label: 'English' },
      { code: 'es', label: 'Español' },
    ],
  },
  plugins: [
    // Email with no transport: a test suite that reads email sets where it
    // goes on the options it finds on the config.
    messagingPlugin({ site: { name: 'Example Organization' } }),
    // A processor the suites never reach: the keys are fakes, and every
    // test that charges stands a fake client in. With an adapter present the
    // flows that need one run, and the webhook route is mounted.
    paymentPlugin({
      access: {
        managePaymentInstructions: holds(),
        reconcilePayments: holds(),
      },
      payee: getOrganizationIdentity,
      processors: [
        stripeAdapter({
          secretKey: 'sk_test_fake',
          webhookSecret: 'whsec_fake',
        }),
      ],
      waysToPay: [
        // Nothing typed: the payee and the address are the organization's.
        { method: 'check' },
        { handle: 'give@example.test', method: 'zelle' },
        { link: 'https://paypal.example/main', method: 'paypal' },
        // Not how a donation is made.
        { method: 'cash', offeredFor: ['orders'] },
      ],
    }),
    // Before donation: a donation is for a location.
    locationPlugin({
      // A development key, for this database alone.
      crypto: {
        encryptionKeys: ['pravaha-dev-only-field-encryption-key-0001'],
      },
      access: {
        updateTimezones: holds(),
        manageActivities: holds(),
        manageLegalEntities: holds(ADMINISTRATOR),
        manageLocations: holds(),
      },
    }),
    donationPlugin({
      access: {
        manageDonations: holds(ADMINISTRATOR, RECORDER),
        readDonations: holds(ADMINISTRATOR, RECORDER),
      } satisfies DonationAccess,
      letter: { logo: path.resolve(dirname, 'logo.svg') },
      notify: { failedPayments: () => [] },
      waysToDonate: [
        { kind: 'employer-matching', name: 'Benevity' },
        {
          kind: 'giving-platform',
          link: 'https://giving.example/fund',
          name: 'PayPal Giving Fund',
        },
        {
          contact: 'treasurer@example.test',
          kind: 'securities',
          // English only: every language reads it.
          note: { en: 'We confirm each transfer by email.' },
        },
      ],
      waysToDonateIntroduction: {
        en: 'Thank you for keeping the lamp lit.',
        es: 'Gracias por mantener la lámpara encendida.',
      },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-donation-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so an app's program never sees it
    // and its own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
