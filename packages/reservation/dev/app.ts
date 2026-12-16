import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  definePlugin,
  type Config,
  type Payload,
  type PayloadRequest,
  type Plugin,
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
import { getRelatedPeople } from '@pravahaone/payload-profile/account'
import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { reservationPlugin, type ReservationAccess } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

type Permission = keyof ReservationAccess

/**
 * The dev app's booking roles and the permissions each one grants; the
 * superuser holds every permission.
 */
const ROLES: Readonly<Record<string, readonly Permission[]>> = {
  'reservation:administrator': [
    'manageBookings',
    'confirmStays',
    'coordinateEventsAt',
    'coordinateStaysAt',
    'manageEvents',
    'manageStaySetup',
    'checkInGuestsAt',
  ],
  'reservation:bookings': ['manageBookings', 'checkInGuestsAt'],
  'reservation:check-in': ['checkInGuestsAt'],
  'reservation:event-coordinator': ['coordinateEventsAt', 'checkInGuestsAt'],
  'reservation:free-stay': ['stayWithoutCharge'],
  'reservation:stay-coordinator': ['coordinateStaysAt'],
}
/** The roles granted per location: such a grant names its locations. */
const PER_LOCATION = new Set([
  'reservation:check-in',
  'reservation:event-coordinator',
  'reservation:stay-coordinator',
])
const SUPERUSER = 'superuser'

type Grant = { locations?: unknown[] | null; role?: string }

/** Returns the account's grants. */
const getGrants = (user: unknown): Grant[] =>
  (user as { grants?: Grant[] } | null)?.grants ?? []

const getIds = (values: unknown[] | null | undefined): string[] =>
  (values ?? []).map((value) =>
    String(
      typeof value === 'object' && value !== null
        ? (value as { id: unknown }).id
        : value,
    ),
  )

/**
 * Returns a permission that holds when the request's account has the
 * superuser's role or one of `roles`.
 */
const holds =
  (...roles: string[]) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    getGrants(req.user).some(
      ({ role }) => role === SUPERUSER || (role && roles.includes(role)),
    )

/**
 * Returns where `user` holds `permission`: `true` everywhere, else the ids of
 * the locations their per-location grants name.
 */
const whereHolds = (user: unknown, permission: Permission): string[] | true => {
  const at = new Set<string>()
  for (const { locations, role } of getGrants(user)) {
    if (role === SUPERUSER) return true
    if (!role || !ROLES[role]?.includes(permission)) continue
    if (!PER_LOCATION.has(role)) return true
    for (const id of getIds(locations)) at.add(id)
  }
  return [...at]
}

/** Returns a booking permission answered from the roles above. */
const decides =
  (permission: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    whereHolds(req.user, permission) === true

/** Returns a booking permission answered by location from the roles above. */
const decidesWhere =
  (permission: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean | string[] => {
    const where = whereHolds(req.user, permission)
    return where === true || (where.length > 0 && where)
  }

/**
 * Returns a recipients function: the addresses of the accounts that hold one of
 * `permissions`, at the booking's location when one is given.
 */
const getHolders =
  (...permissions: Permission[]) =>
  async ({
    location,
    payload,
    req,
  }: {
    location?: null | number | string
    payload: Payload
    req?: PayloadRequest
  }) => {
    const { docs } = await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: { 'grants.role': { exists: true } },
    })
    return docs
      .filter((user) =>
        permissions.some((permission) => {
          const where = whereHolds(user, permission)
          return (
            where === true ||
            (location == null
              ? where.length > 0
              : where.includes(String(location)))
          )
        }),
      )
      .map((user) => user.email)
  }

/**
 * The plugin that adds the `grants` field (a role and its locations) to
 * `users`, ordered after the profile plugin that creates that collection.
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
                  {
                    name: 'locations',
                    type: 'relationship',
                    relationTo: 'locations',
                    hasMany: true,
                  },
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

/**
 * Returns the dev app's plugin entries in order, each factory's own plugins
 * kept together: with stays unless `stays` is false, and with this plugin's
 * `disabled` when given.
 */
export const appPlugins = ({
  disabled,
  stays = true,
}: { disabled?: boolean; stays?: boolean } = {}): Plugin[][] => [
  // Mail with no transport: a suite that reads mail sets the sink on the
  // messaging options it finds on the config.
  [messagingPlugin({ site: { name: 'Example Organization' } })],
  // Links a booking made at an account's email address to that account.
  [
    profilePlugin({
      access: Object.fromEntries(
        PROFILE_PERMISSIONS.map((permission) => [permission, holds()]),
      ) as ProfileAccess,
      records: [
        { collection: 'registrations', email: 'guest.email', link: 'customer' },
        { collection: 'reservations', email: 'guest.email', link: 'customer' },
      ],
    }),
  ],
  [grants()],
  // The keys are fakes and never reach Stripe: every test that charges
  // replaces the client. With an adapter present, the flows that need one
  // run and the webhook route is mounted.
  [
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
    }),
  ],
  content({
    access: Object.fromEntries(
      CONTENT_PERMISSIONS.map((permission) => [
        permission,
        holds('content:administrator'),
      ]),
    ) as ContentAccess,
    notify: { legal: () => [] },
  }),
  [
    locationPlugin({
      access: {
        updateTimezones: holds(),
        manageActivities: holds('location:administrator'),
        manageLegalEntities: holds('location:administrator'),
        manageLocations: holds('location:administrator'),
      },
    }),
  ],
  // A price may invite a donation. No plugin records it here: the suites
  // read the donation from the checkout and the booking's payment entries.
  [
    reservationPlugin({
      access: {
        manageBookings: decides('manageBookings'),
        confirmStays: decides('confirmStays'),
        coordinateEventsAt: decidesWhere('coordinateEventsAt'),
        coordinateStaysAt: decidesWhere('coordinateStaysAt'),
        manageEvents: decides('manageEvents'),
        // The same role the location plugin's `manageLocations` is given.
        manageLocations: holds('location:administrator'),
        manageStaySetup: decides('manageStaySetup'),
        stayWithoutCharge: decides('stayWithoutCharge'),
        checkInGuestsAt: decidesWhere('checkInGuestsAt'),
      },
      notify: {
        bookings: getHolders('manageBookings', 'coordinateEventsAt'),
        stays: getHolders('confirmStays', 'coordinateStaysAt'),
      },
      donationsWithBookings: true,
      // The people the profile plugin records as related to the member.
      relatedPeople: getRelatedPeople,
      stays,
      ...(disabled === undefined ? {} : { disabled }),
    }),
  ],
  [searchIndex],
]

/**
 * Returns the dev app's config, which the plugin is developed and its types
 * generated against: messaging, accounts (a guest is a member), payment,
 * content, locations and this plugin, with its own uploads and the grants
 * above. `plugins` are `appPlugins()` in whatever order the caller lists them.
 *
 * The schema comes from Payload's dev push into the package's own database, so
 * a new database needs only to exist.
 */
export const appConfig = (
  plugins: Plugin[],
  { typesFile = path.resolve(dirname, 'payload-types.ts') } = {},
): Config => ({
  // The dev app's default zone is UTC, which Payload's list does not offer.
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
        process.env.PRAVAHA_RESERVATION_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_reservation',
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
  plugins,
  secret: process.env.PAYLOAD_SECRET || 'pravaha-reservation-dev',
  serverURL: 'http://localhost:3000',
  telemetry: false,
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so an app never compiles it and keeps
    // its own augmentation.
    outputFile: typesFile,
  },
})
