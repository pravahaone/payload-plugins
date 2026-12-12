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
  organizationIdentity,
} from '@pravahaone/payload-location'
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'
import { profilePlugin, type ProfileAccess } from '@pravahaone/payload-profile'
import { relatedPeople } from '@pravahaone/payload-profile/account'
import { PLUGIN_ORDER } from '@pravahaone/shared/payload'

import { reservationPlugin, type ReservationAccess } from '../src'

const dirname = path.dirname(fileURLToPath(import.meta.url))

type Permission = keyof ReservationAccess

/** This site's roles for bookings, by the permissions each answers yes; the superuser answers every one. */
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
/** The roles this site grants per location, a grant naming where. */
const PER_LOCATION = new Set([
  'reservation:check-in',
  'reservation:event-coordinator',
  'reservation:stay-coordinator',
])
const SUPERUSER = 'superuser'

type Grant = { locations?: unknown[] | null; role?: string }

/** The account's grants. */
const grantsOf = (user: unknown): Grant[] =>
  (user as { grants?: Grant[] } | null)?.grants ?? []

const idsOf = (values: unknown[] | null | undefined): string[] =>
  (values ?? []).map((value) =>
    String(
      typeof value === 'object' && value !== null
        ? (value as { id: unknown }).id
        : value,
    ),
  )

/** Whether the request's account holds the superuser's role or one of `roles`. */
const holds =
  (...roles: string[]) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    grantsOf(req.user).some(
      ({ role }) => role === SUPERUSER || (role && roles.includes(role)),
    )

/** Where `user` holds `permission`: `true` everywhere, else the locations their per-location grants name. */
const whereHolds = (user: unknown, permission: Permission): string[] | true => {
  const at = new Set<string>()
  for (const { locations, role } of grantsOf(user)) {
    if (role === SUPERUSER) return true
    if (!role || !ROLES[role]?.includes(permission)) continue
    if (!PER_LOCATION.has(role)) return true
    for (const id of idsOf(locations)) at.add(id)
  }
  return [...at]
}

/** A booking permission, by the roles above. */
const decides =
  (permission: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
    whereHolds(req.user, permission) === true

/** A booking permission answered by location, by the roles above. */
const decidesWhere =
  (permission: Permission) =>
  ({ req }: { req: Pick<PayloadRequest, 'user'> }): boolean | string[] => {
    const where = whereHolds(req.user, permission)
    return where === true || (where.length > 0 && where)
  }

/** Who is told of what the permissions cover: the addresses of the accounts that hold one, at the location where one is named. */
const holdersOf =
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
      payee: organizationIdentity,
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
        updateTimeZones: holds(),
        manageActivities: holds('location:administrator'),
        manageLegalEntities: holds('location:administrator'),
        manageLocations: holds('location:administrator'),
      },
    }),
  ],
  // A price may invite a gift, as it does in a site with the
  // donation module, which records it; the suites stand in for that
  // module and read the gift off the checkout and the ledger.
  [
    reservationPlugin({
      access: {
        manageBookings: decides('manageBookings'),
        confirmStays: decides('confirmStays'),
        coordinateEventsAt: decidesWhere('coordinateEventsAt'),
        coordinateStaysAt: decidesWhere('coordinateStaysAt'),
        manageEvents: decides('manageEvents'),
        // Whoever keeps the locations, as the location plugin is told.
        manageLocations: holds('location:administrator'),
        manageStaySetup: decides('manageStaySetup'),
        stayWithoutCharge: decides('stayWithoutCharge'),
        checkInGuestsAt: decidesWhere('checkInGuestsAt'),
      },
      notify: {
        bookings: holdersOf('manageBookings', 'coordinateEventsAt'),
        stays: holdersOf('confirmStays', 'coordinateStaysAt'),
      },
      gifts: true,
      // The people a member may add by their account: those the profile
      // records as related to them.
      relatedPeople,
      stays,
      ...(disabled === undefined ? {} : { disabled }),
    }),
  ],
  [searchIndex],
]

/**
 * Delivery, the account model (a guest is a member), the payment plugin that
 * holds the processor and the inbox, the editorial content an event carries,
 * the locations rooms belong to, and this package, in a site that is not
 * Pravaha: what the package develops and generates its types against. The
 * site brings its uploads and the grants on its accounts, which name this
 * site's roles; the superuser keeps the content. The platform's part is
 * core's suite's. Schema comes from Payload's dev push into a
 * package-specific database, so a fresh one needs nothing but to exist.
 * `plugins` are `appPlugins()` in whatever order a caller lists them.
 */
export const appConfig = (
  plugins: Plugin[],
  { typesFile = path.resolve(dirname, 'payload-types.ts') } = {},
): Config => ({
  // The site keeps UTC, which Payload's own list of zones does not offer.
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
  typescript: {
    // The generated file augments Payload's `GeneratedTypes`, which is how
    // `src/types.ts` resolves document types inside this package. Nothing
    // under `src/` imports the file, so an app never compiles it and keeps
    // its own augmentation.
    outputFile: typesFile,
  },
})
