import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  type CollectionConfig,
  type Payload,
} from 'payload'
import { fieldAffectsData, fieldIsPresentationalOnly } from 'payload/shared'

import { getLocationOptions } from '@pravahaone/payload-location'
import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import { getAllocationTargets } from '@pravahaone/payload-payment'
import { getStripeWebhooks } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/standalone.config'
import { requestRegistrationEndpoint } from '../../src/endpoints/registration-request'
import { getReservationOptions } from '../../src/options'
import { getWaiverContent } from '../../src/server/waiver'

/**
 * The plugin in a site that is not Pravaha: no registry on the config, the
 * site's options held, two collections overridden, the stays plugin
 * installed, the processor's events and the
 * two inbox targets registered with the payment plugin, and nothing
 * registered with a platform that is not there.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const getCollection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

describe('reservationPlugin() without pravaha()', () => {
  it('boots with no registry on the config', () => {
    expect(payload.config.custom?.pravaha).toBeUndefined()
  })

  it('holds the app’s options, and the app’s permissions answer', () => {
    const options = getReservationOptions(payload)
    expect(options.deadlines).toEqual({
      pendingStayHours: null,
      reminderHoursBefore: 48,
      selfServiceHours: 6,
    })
    expect(options.links).toEqual({ donate: '/donate' })
    expect(options.ageOfMajority).toBe(16)
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.checkInGuestsAt(asking({ id: 1 }))).toBe(true)
    expect(options.access.checkInGuestsAt(asking(null))).toBe(false)
  })

  it('installs its collections as the app would have them', () => {
    const events = getCollection('events')
    expect(events.admin?.group).toBe('Standalone')
    expect(
      events.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'appField',
      ),
    ).toBe(true)
    for (const slug of ['reservations', 'stay-rooms', 'stay-types']) {
      expect(payload.collections[slug as never], slug).toBeDefined()
    }
    // A collection the stays plugin builds is the site's to override too,
    // and keeps the stays plugin's own fields and this plugin's.
    const rooms = getCollection('stay-rooms')
    for (const name of ['appField', 'quantity', 'location']) {
      expect(
        rooms.fields.some(
          (field) => fieldAffectsData(field) && field.name === name,
        ),
        name,
      ).toBe(true)
    }
  })

  it('registers with the payment plugin', () => {
    expect(getStripeWebhooks(payload).map((entry) => entry.owner)).toContain(
      'reservation',
    )
    expect(
      getAllocationTargets(payload)
        .map((target) => target.key)
        .filter((key) => key.startsWith('reservation')),
    ).toHaveLength(2)
  })
})

/** Every `relationTo` and join `collection` named by a field, at any depth. */
const getTargets = (fields: unknown, seen = new Set<unknown>()): string[] => {
  if (!fields || typeof fields !== 'object' || seen.has(fields)) return []
  seen.add(fields)
  return Object.entries(fields).flatMap(([key, inner]) =>
    key === 'relationTo' || (key === 'collection' && typeof inner === 'string')
      ? [inner].flat().filter((slug) => typeof slug === 'string')
      : getTargets(inner, seen),
  )
}

/** A field by its name, a `ui` field (the report button) included. */
const fieldNamed = (config: CollectionConfig, name: string) =>
  config.fields.find(
    (field) =>
      (fieldAffectsData(field) || fieldIsPresentationalOnly(field)) &&
      field.name === name,
  ) as (Record<string, unknown> & { fields?: unknown }) | undefined

describe('content’s collections, under the app’s slugs', () => {
  it('are what the location plugin takes from content’s map, and what the app names to reservation', () => {
    expect(getReservationOptions(payload).slugMap).toMatchObject({
      albums: 'galleries',
      legalDocuments: 'policies',
      posts: 'stories',
    })
    expect(getLocationOptions(payload).slugMap).toMatchObject({
      forms: 'inquiry-forms',
      pages: 'sections',
    })
  })

  it('name the app’s legal documents as a waiver, and read the waiver there', async () => {
    for (const slug of ['events', 'stay-types', 'waiver-snapshots']) {
      const targets = getTargets(getCollection(slug).fields)
      expect(targets, slug).toContain('policies')
      expect(targets, slug).not.toContain('legal-documents')
    }
    const document = await payload.create({
      collection: 'policies' as never,
      data: {
        _status: 'published',
        body: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: 'Take care.', version: 1 }],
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
        slug: `waiver-${Date.now().toString(36)}`,
        title: 'Waiver',
        type: 'other',
        version: '1',
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    const read = await getWaiverContent(req, (document as { id: string }).id)
    expect(read.version).toBe('1')
    expect(read.content.en?.title).toBe('Waiver')
  })

  it('⚠️ will not freeze a waiver no language of which is published', async () => {
    const draft = await payload.create({
      collection: 'policies' as never,
      data: {
        _status: 'draft',
        body: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [
                  { type: 'text', text: 'A starting text.', version: 1 },
                ],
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
        slug: `draft-waiver-${Date.now().toString(36)}`,
        title: 'Draft waiver',
        type: 'other',
        version: '1',
      } as never,
      draft: true,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    await expect(
      getWaiverContent(req, (draft as { id: string }).id),
    ).rejects.toThrow(/no published text/)
  })

  it('give the location field to the app’s pages and forms, and join the pages to a location', () => {
    expect(fieldNamed(getCollection('sections'), 'location')).toBeDefined()
    expect(fieldNamed(getCollection('locations'), 'pages')).toMatchObject({
      collection: 'sections',
      type: 'join',
    })
    expect(
      getTargets(fieldNamed(getCollection('inquiry-forms'), 'routes')),
    ).toContain('locations')
  })

  it('open a report among the app’s posts', () => {
    const report = fieldNamed(getCollection('events'), 'writeReport') as {
      admin?: { components?: { Field?: { clientProps?: unknown } } }
    }
    // This site's location plugin adds a location to its pages only.
    expect(report.admin?.components?.Field?.clientProps).toEqual({
      location: false,
      posts: 'stories',
    })
  })
})

describe('a visitor’s registration in an app with no accounts of Pravaha’s', () => {
  it('is placed as the guest they name, and mailed to them with its ticket', async () => {
    const stamp = Date.now().toString(36)
    const sink = mkdtempSync(join(tmpdir(), 'reservation-standalone-'))
    getMessagingOptions(payload).mail.sink = sink
    const place = await payload.create({
      collection: 'locations',
      data: {
        name: `Hall ${stamp}`,
        slug: `hall-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    const start = Date.now() + 200 * 3_600_000
    const event = await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        location: place.id,
        sessions: [
          {
            capacity: 5,
            endTime: new Date(start + 7_200_000).toISOString(),
            startTime: new Date(start).toISOString(),
          },
        ],
        slug: `talk-${stamp}`,
        title: `Talk ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const address = `visitor-${stamp}@example.test`
    const req = await createPayloadRequest({ payload })
    req.data = {
      eventId: event.id,
      guest: { email: address, name: 'Vee Visitor' },
      party: [],
      sessionIds: (event.sessions ?? []).map((session) => session.id),
      waiverAccepted: true,
    }
    const response = (await requestRegistrationEndpoint.handler(
      req,
    )) as Response
    expect(response.status).toBe(201)
    // The visitor's answer names nothing; the registration is theirs by address.
    expect(await response.json()).toEqual({ sent: true })
    const stored = await payload.findOne({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
      where: { 'guest.email': { equals: address } },
    })
    expect(stored).toMatchObject({
      guest: { email: address, name: 'Vee Visitor' },
      status: 'confirmed',
    })
    await deliverQueuedMail(payload)
    const sent = readdirSync(sink).map(
      (file) =>
        JSON.parse(readFileSync(join(sink, file), 'utf8')) as { to: string },
    )
    expect(sent.map((mail) => mail.to)).toEqual([address])
  })
})
