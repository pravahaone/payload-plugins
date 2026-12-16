import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { importExportPlugin } from '@payloadcms/plugin-import-export'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  buildConfig,
  definePlugin,
  type Payload,
  type PayloadRequest,
} from 'payload'

import {
  content,
  searchIndex,
  type ContentAccess,
} from '@pravahaone/payload-content'
import {
  locationPlugin,
  getOrganizationIdentity,
} from '@pravahaone/payload-location'
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'
import { profilePlugin, type ProfileAccess } from '@pravahaone/payload-profile'
import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { storePlugin, type StoreAccess } from '../src'
import { createStoreImportExportOptions } from '../src/import-export'

const dirname = path.dirname(fileURLToPath(import.meta.url))

type Permission = keyof StoreAccess

/**
 * The test app's store roles, by the permissions each grants; the superuser
 * holds every one.
 */
const ROLES: Readonly<Record<string, readonly Permission[]>> = {
  'store:administrator': [
    'manageProducts',
    'manageInventory',
    'manageStoreSettings',
    'manageOrders',
  ],
  'store:fulfillment': ['manageOrders'],
  'store:merchandiser': ['manageProducts', 'manageInventory'],
  'store:inventory-manager': ['manageInventory'],
}
const SUPERUSER = 'superuser'

/** Returns the roles an account holds, from its grants. */
const getRoles = (user: unknown): string[] =>
  ((user as { grants?: { role?: string }[] } | null)?.grants ?? []).flatMap(
    ({ role }) => (role ? [role] : []),
  )

/** Returns the roles that grant `permission`, the superuser's among them. */
const rolesFor = (permission?: Permission): string[] => [
  SUPERUSER,
  ...Object.keys(ROLES).filter(
    (role) => permission !== undefined && ROLES[role]!.includes(permission),
  ),
]

/**
 * Returns a permission that answers yes for the roles above that hold
 * `permission`, by the account's grants; with none named, for the superuser
 * alone.
 */
const decides =
  (permission?: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    getRoles(req.user).some((role) => rolesFor(permission).includes(role))

/**
 * Returns a function that gives the email addresses of the accounts holding
 * `permission`, for `notify`.
 */
const getHolders =
  (permission: Permission) =>
  async ({ payload, req }: { payload: Payload; req?: PayloadRequest }) => {
    const { docs } = await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: { 'grants.role': { in: rolesFor(permission) } },
    })
    return docs.map((user) => user.email)
  }

/**
 * A plugin that adds the `grants` field to the test app's accounts, once the
 * profile plugin has made them.
 */
const grants = definePlugin({
  slug: 'app-grants',
  order: PLUGIN_ORDER.accounts + 1,
  plugin: ({ config }) => {
    config.collections = (config.collections ?? []).map((collection) =>
      collection.slug === 'users'
        ? {
            ...collection,
            fields: [
              ...collection.fields,
              {
                name: 'grants',
                type: 'array',
                fields: [
                  { name: 'role', type: 'text', required: true },
                  { name: 'note', type: 'text' },
                ],
              },
            ],
          }
        : collection,
    )
    return config
  },
})

const CONTENT_PERMISSIONS: readonly (keyof ContentAccess)[] = [
  'manageAlbums',
  'manageHeaderAndFooter',
  'manageForms',
  'updateLegalDocuments',
  'managePages',
  'managePosts',
  'manageRedirects',
  'manageTags',
  'addPhotos',
  'publishContent',
  'manageLegalDocuments',
  'authorPosts',
  'reindexSearch',
]

const PROFILE_PERMISSIONS: readonly (keyof ProfileAccess)[] = [
  'manageCredentials',
  'updateUsers',
  'eraseUsers',
  'writeUserRecords',
  'manageUserRecords',
  'memorializeUsers',
  'mergeUsers',
  'readUsers',
  'reassignUserRecords',
]

/** Returns every permission of `names`, granted to the superuser alone. */
const superuserDecides = <Name extends string>(names: readonly Name[]) =>
  Object.fromEntries(names.map((name) => [name, decides()])) as Record<
    Name,
    ReturnType<typeof decides>
  >

/**
 * The app the plugin is developed and its types generated against, with the
 * messaging, profile, payment, content and location plugins and Payload's
 * import-export plugin. The app brings its uploads and the grants on its
 * accounts, which name the roles above; the superuser holds the rest. The
 * schema comes from Payload's dev push into the package's own database, so
 * a new one needs nothing but to exist.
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
        process.env.PRAVAHA_STORE_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_store',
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
    // Email delivery with no transport: a suite that reads email sets where
    // it goes on the options it finds on the config.
    messagingPlugin({ site: { name: 'Example Organization' } }),
    profilePlugin({
      access: superuserDecides(PROFILE_PERMISSIONS) as ProfileAccess,
    }),
    grants(),
    // A Stripe account the suites never reach: the keys are fake, and every
    // test that charges puts a fake client in its place.
    paymentPlugin({
      access: {
        managePaymentInstructions: decides(),
        reconcilePayments: decides(),
      },
      payee: getOrganizationIdentity,
      processors: [
        stripeAdapter({
          secretKey: 'sk_test_fake',
          webhookSecret: 'whsec_fake',
        }),
      ],
    }),
    ...content({
      access: superuserDecides(CONTENT_PERMISSIONS) as ContentAccess,
      notify: { legal: () => [] },
    }),
    locationPlugin({
      access: {
        updateTimezones: decides(),
        manageActivities: decides(),
        manageLegalEntities: decides(),
        manageLocations: decides(),
      },
    }),
    storePlugin({
      access: {
        manageProducts: decides('manageProducts'),
        manageInventory: decides('manageInventory'),
        manageStoreSettings: decides('manageStoreSettings'),
        manageOrders: decides('manageOrders'),
      },
      notify: { orders: getHolders('manageOrders') },
      payAtPickup: true,
      // The rules the suites price carts by: a tier from 50.00, a rate for
      // the United States and one for everywhere else, and Illinois's tax.
      shippingRates: [
        {
          label: { en: 'Domestic', es: 'Doméstico' },
          countries: ['US'],
          bands: [
            { upTo: 500, amount: 400 },
            { upTo: 2000, amount: 900 },
          ],
          freeAbove: 20000,
        },
        { label: 'Rest of world', bands: [{ upTo: 1000, amount: 2500 }] },
      ],
      taxRates: [{ country: 'US', region: 'IL', percent: 10 }],
      volumeTiers: [{ threshold: 5000, percent: 10 }],
    }),
    // The catalog's spreadsheets, added as the docs tell an app to: after
    // the store, which makes the collections.
    Object.assign(importExportPlugin(createStoreImportExportOptions()), {
      order: 100,
    }),
    searchIndex,
  ],
  secret: process.env.PAYLOAD_SECRET || 'pravaha-store-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so an app's program never sees it and
    // its own augmentation stands alone there.
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
