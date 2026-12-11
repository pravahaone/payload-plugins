import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import {
  contentPlugin,
  editorialRecords,
  formBuilder,
  seo,
} from '@pravahaone/payload-content'
import { locationPlugin } from '@pravahaone/payload-location'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { storePlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// This app's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The plugin in an app with no profile plugin, as any Payload app would
 * install it. The app brings its own auth and upload collections, the
 * payment plugin that holds the Stripe adapter and the payments inbox, the
 * location plugin that pickup and stock counts need, and the content plugin
 * with plugin-seo, whose meta group a product carries. The currency and the
 * weight unit are the app's, payment at pickup is on, and one collection is
 * overridden. It shares the package's database with `payload.config.ts`
 * under its own Postgres schema, so the two never push over each other.
 */
export default buildConfig({
  collections: [
    {
      slug: 'media',
      fields: [{ name: 'alt', type: 'text' }],
      upload: { staticDir: path.resolve(dirname, 'standalone-media') },
    },
    {
      slug: 'users',
      auth: true,
      fields: [
        { name: 'name', type: 'text' },
        { name: 'stripeCustomerId', type: 'text' },
      ],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, '../src/migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_STORE_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_store',
    },
    push: true,
    schemaName: 'standalone',
  }),
  editor: lexicalEditor(),
  localization: {
    defaultLocale: 'en',
    locales: ['en', 'es'],
  },
  plugins: [
    paymentPlugin({
      access: {
        managePaymentInstructions: signedIn,
        reconcilePayments: signedIn,
      },
      processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
    }),
    contentPlugin({
      access: {
        manageAlbums: signedIn,
        manageHeaderAndFooter: signedIn,
        manageForms: signedIn,
        updateLegalDocuments: signedIn,
        managePages: signedIn,
        managePosts: signedIn,
        manageRedirects: signedIn,
        manageTags: signedIn,
        addPhotos: signedIn,
        publishContent: signedIn,
        manageLegalDocuments: signedIn,
        authorPosts: signedIn,
        reindexSearch: signedIn,
      },
      notify: { legal: () => [] },
    }),
    editorialRecords({ access: { write: signedIn } }),
    formBuilder,
    seo,
    locationPlugin({
      access: {
        updateTimeZones: signedIn,
        manageActivities: signedIn,
        manageLegalEntities: signedIn,
        manageLocations: signedIn,
      },
    }),
    storePlugin({
      access: {
        manageProducts: signedIn,
        manageInventory: signedIn,
        manageStoreSettings: signedIn,
        manageOrders: signedIn,
      },
      currency: 'EUR',
      // Nobody here is told of an order.
      notify: { orders: () => [] },
      overrides: {
        coupons: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: { ...defaultCollection.admin, group: 'Standalone' },
          fields: [
            ...defaultCollection.fields,
            { name: 'appField', type: 'text' },
          ],
        }),
        storeSettings: ({ defaultGlobal }) => ({
          ...defaultGlobal,
          admin: { ...defaultGlobal.admin, group: 'Standalone' },
        }),
      },
      payAtPickup: true,
      weightUnit: 'oz',
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-store-standalone',
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
