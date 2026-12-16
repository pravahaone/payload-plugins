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

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { reservationPlugin } from '../../src'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event } from '../../src/types'

/**
 * The plugin in a site with no legal documents, and so no content plugin: it boots, asks no waiver, and keeps none of a
 * waiver's fields or its frozen wordings. Its own Postgres schema in the
 * package's database.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))
const HOUR = 60 * 60 * 1000
const stamp = Date.now().toString(36)
/** Far enough ahead that no self-service deadline is near. */
const EVENT_STARTS_IN_HOURS = 400

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

let payload: Payload

const getCollection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

/** Every field name a collection declares, at any depth. */
const namesIn = (fields: CollectionConfig['fields']): string[] =>
  [...JSON.stringify(fields).matchAll(/"name":"([^"]+)"/g)].map(
    ([, name]) => name!,
  )

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'media',
          fields: [{ name: 'alt', type: 'text' }],
          upload: {
            staticDir: path.resolve(dirname, '../../dev/without-waivers-media'),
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
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_RESERVATION_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_reservation',
        },
        push: true,
        schemaName: 'without_waivers',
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
        reservationPlugin({
          access: {
            manageBookings: signedIn,
            coordinateEventsAt: signedIn,
            coordinateStaysAt: signedIn,
            manageEvents: signedIn,
            checkInGuestsAt: signedIn,
          },
          notify: { bookings: () => [] },
          stays: false,
        }),
      ],
      secret: 'pravaha-reservation-without-waivers',
      admin: { timezones: { defaultTimezone: 'America/Chicago' } },
      telemetry: false,
    }),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('reservationPlugin() where the app has no legal documents', () => {
  it('offers no "Write the report" where no posts collection takes reports', () => {
    expect(namesIn(getCollection('events').fields)).not.toContain('writeReport')
  })

  it('keeps none of a waiver’s fields or frozen wordings', () => {
    expect('waiver-snapshots' in payload.collections).toBe(false)
    for (const slug of ['events', 'registrations']) {
      const names = namesIn(getCollection(slug).fields)
      for (const name of ['waiver', 'waiverRule', 'askedWaiver']) {
        expect(names, `${slug}.${name}`).not.toContain(name)
      }
    }
  })

  it('registers a member with no waiver asked', async () => {
    const start = Date.now() + EVENT_STARTS_IN_HOURS * HOUR
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        sessions: [
          {
            capacity: 5,
            endTime: new Date(start + 2 * HOUR).toISOString(),
            label: 'Day 1',
            startTime: new Date(start).toISOString(),
          },
        ],
        slug: `event-${stamp}`,
        title: `Event ${stamp}`,
        venue: `Hall ${stamp}`,
      } as never,
      overrideAccess: true,
    })) as Event
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `member-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const registration = await placeRegistration({
      customerId: member.id,
      event,
      party: [],
      req: await createPayloadRequest({ payload, user: member as never }),
      sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
      waiverAccepted: false,
    })
    expect(registration.status).toBe('confirmed')
  })
})
