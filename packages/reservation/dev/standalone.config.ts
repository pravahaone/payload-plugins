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
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { reservationPlugin } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// Every signed-in account is staff here.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * The content plugin's collection slugs under this app's own names, which the
 * location and reservation plugins also read: the legal documents a waiver
 * links to, the pages a location may own, the posts and albums that may name an
 * event, and the forms a route may send to a location.
 */
const contentSlugs = {
  albums: 'galleries',
  formSubmissions: 'inquiries',
  forms: 'inquiry-forms',
  legalDocuments: 'policies',
  pages: 'sections',
  posts: 'stories',
}

/**
 * A config that installs the plugin without the profile plugin, the way an app
 * would: its own auth and upload collections, the messaging, payment and
 * location plugins, and the content plugin under the app's own slugs. It sets
 * one deadline and overrides two collections, one of them built by
 * `payload-reserve`.
 *
 * It shares the package's database with `payload.config.ts` under its own
 * Postgres schema, so the two schemas never push over each other.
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
        { name: 'publicId', type: 'text' },
      ],
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_RESERVATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_reservation',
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
    messagingPlugin({
      mail: {
        sender: {
          address: 'events@example.com',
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
      slugMap: contentSlugs,
    }),
    editorialRecords({ access: { write: signedIn } }),
    formBuilder,
    seo,
    locationPlugin({
      access: {
        updateTimezones: signedIn,
        manageActivities: signedIn,
        manageLegalEntities: signedIn,
        manageLocations: signedIn,
      },
      collections: [contentSlugs.pages],
    }),
    reservationPlugin({
      access: {
        manageBookings: signedIn,
        confirmStays: signedIn,
        coordinateEventsAt: signedIn,
        coordinateStaysAt: signedIn,
        manageEvents: signedIn,
        manageLocations: signedIn,
        manageStaySetup: signedIn,
        stayWithoutCharge: signedIn,
        checkInGuestsAt: signedIn,
      },
      // Nobody here is told of a booking.
      notify: { bookings: () => [], stays: () => [] },
      stays: true,
      deadlines: { selfServiceHours: 6 },
      links: { donate: '/donate' },
      ageOfMajority: 16,
      // The content plugin's collections under this app's slugs, which the
      // app passes to each plugin that reads them.
      slugMap: {
        albums: contentSlugs.albums as never,
        legalDocuments: contentSlugs.legalDocuments as never,
        posts: contentSlugs.posts as never,
      },
      overrides: {
        events: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: { ...defaultCollection.admin, group: 'Standalone' },
          fields: [
            ...defaultCollection.fields,
            { name: 'appField', type: 'text' },
          ],
        }),
        stayRooms: ({ defaultCollection }) => ({
          ...defaultCollection,
          fields: [
            ...defaultCollection.fields,
            { name: 'appField', type: 'text' },
          ],
        }),
      },
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-reservation-standalone',
  serverURL: 'https://example.com',
  telemetry: false,
  typescript: {
    // Types are generated from `payload.config.ts`; this config is booted by
    // the integration suite and generates nothing.
    autoGenerate: false,
    outputFile: path.resolve(dirname, 'standalone-types.ts'),
  },
})
