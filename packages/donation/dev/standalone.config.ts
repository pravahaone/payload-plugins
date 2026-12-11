import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import { locationPlugin } from '@pravahaone/payload-location'
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { donationPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// In this app, every signed-in account is staff.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The plugin in a plain Payload app without the profile plugin: its own auth
 * and upload collections under their own slugs, with the payment, messaging
 * and location plugins; the account page is moved and one collection
 * overridden, as an app would. A donor is an email, or an account with no
 * public id. It shares the package's database with `payload.config.ts` under
 * its own Postgres schema, so the two never push over each other.
 */
export default buildConfig({
  collections: [
    {
      slug: 'pictures',
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'standalone-media') },
    },
    {
      slug: 'accounts',
      auth: true,
      fields: [{ name: 'name', type: 'text' }],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, '../src/migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_DONATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_donation',
    },
    push: true,
    schemaName: 'standalone',
  }),
  editor: lexicalEditor(),
  plugins: [
    messagingPlugin({
      mail: {
        sender: {
          address: 'giving@example.com',
          name: 'Example Organization',
        },
      },
      site: { name: 'Example Organization' },
    }),
    paymentPlugin({
      access: {
        managePaymentInstructions: signedIn,
        reconcilePayments: signedIn,
      },
      slugs: { media: 'pictures' as never, users: 'accounts' as never },
      processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
    }),
    locationPlugin({
      access: {
        updateTimeZones: signedIn,
        manageActivities: signedIn,
        manageLegalEntities: signedIn,
        manageLocations: signedIn,
      },
      slugs: { media: 'pictures' as never },
    }),
    donationPlugin({
      access: {
        manageDonations: signedIn,
        readDonations: signedIn,
      },
      accountPath: '/me/giving',
      notify: { failedPayments: () => [] },
      letter: { logo: path.resolve(dirname, 'logo.svg') },
      overrides: {
        donations: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: { ...defaultCollection.admin, group: 'Standalone' },
          fields: [
            ...defaultCollection.fields,
            { name: 'appField', type: 'text' },
          ],
        }),
      },
      slugs: { users: 'accounts' as never },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-donation-standalone',
  serverURL: 'https://example.com',
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
