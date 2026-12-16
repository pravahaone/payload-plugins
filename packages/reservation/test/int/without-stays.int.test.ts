import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type CollectionConfig,
  type Payload,
} from 'payload'

import { content } from '@pravahaone/payload-content'
import {
  getAllocationTargets,
  paymentPlugin,
} from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { reservationPlugin } from '../../src'
import { reservationRefunds } from '../../src/server/refunds'
import { placeRegistration } from '../../src/server/registration-placement'
import { getEventTimezone } from '../../src/server/time-zone'
import type { Event, Registration } from '../../src/types'

/**
 * The plugin in a site that offers events and says nothing of stays,
 * and has no locations or SEO plugin: none of the
 * stays plugin's collections or routes, an event held at a venue in words
 * on the site's clock, with no lodging, no `meta` tab and a registration
 * with no bed, and the paths that read both kinds of booking reading
 * registrations alone. Its own Postgres schema in the package's database.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))
const HOUR = 60 * 60 * 1000
const stamp = Date.now().toString(36)
/** Far enough ahead that no self-service deadline is near. */
const EVENT_STARTS_IN_HOURS = 400
const SEATS = 5
const PASSWORD = 'int-test-password-1'
const STAY_SLUGS = ['reservations', 'schedules', 'stay-rooms', 'stay-types']

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

let payload: Payload
let event: Event
let member: { email: string; id: number | string }

const getCollection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

/** Every field name a collection declares, at any depth. */
const namesIn = (fields: CollectionConfig['fields']): string[] =>
  [...JSON.stringify(fields).matchAll(/"name":"([^"]+)"/g)].map(
    ([, name]) => name!,
  )

const register = async (lodging?: {
  requested: boolean
}): Promise<Registration> =>
  placeRegistration({
    customerId: member.id,
    event,
    ...(lodging ? { lodging } : {}),
    party: [],
    req: await createPayloadRequest({ payload, user: member as never }),
    sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
    waiverAccepted: true,
  })

const cancel = (registration: Registration) =>
  payload.update({
    collection: 'registrations',
    id: registration.id,
    data: { status: 'cancelled' },
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'media',
          fields: [{ name: 'alt', type: 'text' }],
          upload: {
            staticDir: path.resolve(dirname, '../../dev/without-stays-media'),
          },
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
        // A registration's public id is derived from a UUID.
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_RESERVATION_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_reservation',
        },
        push: true,
        schemaName: 'without_stays',
      }),
      editor: lexicalEditor(),
      plugins: [
        paymentPlugin({
          access: {
            managePaymentInstructions: signedIn,
            reconcilePayments: signedIn,
          },
          processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
        }),
        // The content module as a site installs it, its listing block
        // included, which builds what the plugin registers to list; all
        // but the SEO plugin, which an event's `meta` tab is for.
        ...content({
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
        }).filter((plugin) => plugin.slug !== '@payloadcms/plugin-seo'),
        reservationPlugin({
          // Without stays, the permissions only stays ask and who hears of a
          // stay are left out.
          access: {
            manageBookings: signedIn,
            coordinateEventsAt: signedIn,
            manageEvents: signedIn,
            checkInGuestsAt: signedIn,
          },
          // Nobody here is told of a booking.
          notify: { bookings: () => [] },
        }),
      ],
      secret: 'pravaha-reservation-without-stays',
      // An event's clock where it names no location.
      admin: { timezones: { defaultTimezone: 'America/Chicago' } },
      telemetry: false,
    }),
  })

  const waiver = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: 'published',
      body: {
        root: {
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [{ type: 'text', text: 'At my own risk.', version: 1 }],
              version: 1,
            },
          ],
          direction: 'ltr',
          format: '',
          indent: 0,
          version: 1,
        },
      },
      effectiveDate: new Date().toISOString(),
      slug: `waiver-${stamp}`,
      title: `Waiver ${stamp}`,
      type: 'other',
      version: '1',
    } as never,
    overrideAccess: true,
  })
  const start = Date.now() + EVENT_STARTS_IN_HOURS * HOUR
  event = (await payload.create({
    collection: 'events',
    data: {
      _status: 'published',
      sessions: [
        {
          capacity: SEATS,
          endTime: new Date(start + 2 * HOUR).toISOString(),
          label: 'Day 1',
          startTime: new Date(start).toISOString(),
        },
      ],
      slug: `event-${stamp}`,
      title: `Event ${stamp}`,
      venue: `Hall ${stamp}`,
      waiver: waiver.id,
    } as never,
    overrideAccess: true,
  })) as Event
  member = (await payload.create({
    collection: 'users',
    data: {
      email: `member-${stamp}@example.test`,
      password: PASSWORD,
    } as never,
    overrideAccess: true,
  })) as typeof member
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('reservationPlugin() in an app that asks for no stays', () => {
  it('installs none of the stays plugin’s collections or routes', () => {
    for (const slug of STAY_SLUGS) {
      expect(slug in payload.collections, slug).toBe(false)
    }
    expect(
      (payload.config.endpoints ?? []).filter((endpoint) =>
        endpoint.path.startsWith('/reserve'),
      ),
    ).toEqual([])
  })

  it('holds an event at a venue in words, on the site’s clock, where the app has no locations', async () => {
    expect('locations' in payload.collections).toBe(false)
    const names = namesIn(getCollection('events').fields)
    expect(names).toContain('venue')
    expect(names).not.toContain('location')
    expect(event.venue).toBe(`Hall ${stamp}`)
    expect(await getEventTimezone(payload, event)).toBe('America/Chicago')
  })

  it('refuses stays where there are no locations for their rooms', async () => {
    const plugin = reservationPlugin({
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
      notify: { bookings: () => [], stays: () => [] },
      stays: true,
    })
    await expect(
      buildConfig({
        collections: [
          { slug: 'media', fields: [], upload: true },
          { slug: 'users', auth: true, fields: [] },
        ],
        db: postgresAdapter({ pool: { connectionString: 'postgresql://-' } }),
        plugins: [
          paymentPlugin({
            access: {
              managePaymentInstructions: signedIn,
              reconcilePayments: signedIn,
            },
          }),
          plugin,
        ],
        secret: 'no-places',
      }),
    ).rejects.toThrow(/stays are rooms at locations/)
  })

  it('offers the payments inbox registrations, and no stays', () => {
    expect(
      getAllocationTargets(payload)
        .map((target) => target.key)
        .filter((key) => key.startsWith('reservation')),
    ).toEqual(['reservation.registrations'])
  })

  it('gives an event no meta tab without the SEO plugin', () => {
    expect(namesIn(getCollection('events').fields)).not.toContain('meta')
  })

  it('gives an event no lodging and a registration no bed', () => {
    expect(namesIn(getCollection('events').fields)).not.toContain('lodging')
    const fields = namesIn(getCollection('registrations').fields)
    for (const name of ['lodging', 'needsBed', 'reservation']) {
      expect(fields, name).not.toContain(name)
    }
  })

  it('registers a member and cancels the registration', async () => {
    const placed = await register()
    expect(placed.status).toBe('confirmed')
    expect((await cancel(placed)).status).toBe('cancelled')
  })

  it('places a registration that asks for a bed without one, since the event offers none', async () => {
    const placed = await register({ requested: true })
    expect(placed.status).toBe('confirmed')
    expect(placed).not.toHaveProperty('reservation')
    await cancel(placed)
  })

  it('finds no stay paid by a refunded payment', async () => {
    await expect(
      reservationRefunds.find({
        paymentId: `pi_unknown_${stamp}`,
        processor: 'stripe',
        req: await createPayloadRequest({ payload }),
      }),
    ).resolves.toEqual([])
  })
})
