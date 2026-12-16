import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path, { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import { content } from '@pravahaone/payload-content'
import { messagingPlugin } from '@pravahaone/payload-messaging'
import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { reservationPlugin } from '../../src'
import { sendLinkedGuestEmail } from '../../src/email/linked-guest'
import { getCheckIn } from '../../src/server/event-check-in'
import { createEventServer } from '../../src/server/events'
import { getCheckInAnswer } from '../../src/server/get-check-in-answer'
import { placeRegistration } from '../../src/server/registration-placement'
import { computeTicketCode } from '../../src/server/ticket-code'
import { buildTicketPass } from '../../src/server/wallet/ticket-pass'
import type { Event, Registration } from '../../src/types'

/**
 * The plugin's reads follow the app's own fallback rules: a language whose
 * `fallbackLocale` is another language shows that language's words where
 * its own are missing, not the default language's. A config of its own,
 * under its own Postgres schema, since the dev config has no such language.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))
const HOUR = 60 * 60 * 1000
const stamp = Date.now().toString(36)

/** A language that falls back to Spanish, not to English. */
const MEXICAN = 'es-MX'
const ENGLISH = `Gathering ${stamp}`
const SPANISH = `Encuentro ${stamp}`

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-fallback-'))

let payload: Payload
let event: Event
let member: { email: string; id: number | string }
let registration: Registration

/** The mail the sink holds for `to`, once the queue is sent. */
const mailTo = async (to: string) => {
  await deliverQueuedMail(payload)
  return readdirSync(sinkDir)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
    .filter((mail: { to: string }) => mail.to === to) as {
    subject: string
    text: string
  }[]
}

const createMember = async (name: string) =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${name}-${stamp}@example.com`,
      name,
      password: 'int-test-password-1',
      preferredLocale: MEXICAN,
    } as never,
    overrideAccess: true,
  })) as unknown as { email: string; id: number | string }

/** A request in `locale`, as a route would have it. */
const requestIn = (locale: string, user?: unknown) =>
  createPayloadRequest({ locale, payload, user: user as never })

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'media',
          fields: [{ name: 'alt', type: 'text' }],
          upload: {
            staticDir: path.resolve(dirname, '../../dev/fallback-media'),
          },
        },
        {
          slug: 'users',
          auth: true,
          fields: [
            { name: 'name', type: 'text' },
            { name: 'preferredLocale', type: 'text' },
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
        schemaName: 'fallback',
      }),
      editor: lexicalEditor(),
      localization: {
        defaultLocale: 'en',
        fallback: true,
        locales: [
          { code: 'en', label: 'English' },
          { code: 'es', label: 'Español' },
          { code: MEXICAN, fallbackLocale: 'es', label: 'Español (México)' },
        ],
      },
      plugins: [
        messagingPlugin({
          mail: {
            sender: { address: 'events@example.com', name: 'Example' },
            sink: sinkDir,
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
      secret: process.env.PAYLOAD_SECRET || 'pravaha-reservation-fallback',
      serverURL: 'https://example.com',
      // An event's clock where it names no location.
      admin: { timezones: { defaultTimezone: 'America/Chicago' } },
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: 'fallback-locale',
  })

  const start = Date.now() + 400 * HOUR
  const created = (await payload.create({
    collection: 'events',
    data: {
      _status: 'published',
      sessions: [
        {
          capacity: 5,
          endTime: new Date(start + 2 * HOUR).toISOString(),
          startTime: new Date(start).toISOString(),
        },
      ],
      slug: `gathering-${stamp}`,
      title: ENGLISH,
    } as never,
    overrideAccess: true,
  })) as Event
  // Only the title is written in Spanish: an update of `sessions` without
  // their ids would replace the rows.
  event = (await payload.update({
    collection: 'events',
    data: { _status: 'published', title: SPANISH } as never,
    id: created.id,
    locale: 'es',
    overrideAccess: true,
  })) as unknown as Event
  event = (await payload.findByID({
    collection: 'events',
    id: created.id,
    overrideAccess: true,
  })) as Event

  member = await createMember('member')
  // Placed as a route places it, in a request read in English.
  const placed = await placeRegistration({
    customerId: member.id,
    event,
    party: [],
    req: await requestIn('en', member),
    sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
    waiverAccepted: true,
  })
  registration = (await payload.findByID({
    collection: 'registrations',
    depth: 1,
    id: placed.id,
    overrideAccess: true,
  })) as Registration
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a language that falls back to another', () => {
  const events = createEventServer(async () => payload)

  it('lists the upcoming events in the language they fall back to', async () => {
    const upcoming = async (locale: string) =>
      (await events.getUpcomingEvents(locale))
        .filter(({ id }) => id === event.id)
        .map(({ title }) => title)
    expect(await upcoming('es')).toEqual([SPANISH])
    expect(await upcoming(MEXICAN)).toEqual([SPANISH])
  })

  it('reads an event’s page in the language it falls back to', async () => {
    const bySlug = (locale: string) =>
      events.getEventBySlug({ locale, slug: event.slug! })
    expect((await bySlug('es'))?.title).toBe(SPANISH)
    expect((await bySlug(MEXICAN))?.title).toBe(SPANISH)
  })

  it('names the calendar’s entries in the language they fall back to', async () => {
    const entries = await events.getCalendarEntries({
      event: event.slug!,
      locale: MEXICAN,
      pageUrl: (slug) => `https://example.com/events/${slug}`,
    })
    expect(entries.map(({ summary }) => summary)).toEqual([SPANISH])
  })

  it('names the event in the language it falls back to on a wallet pass', async () => {
    // The request is the caller's, read in English: the pass is the guest's.
    const pass = await buildTicketPass({
      payload,
      req: await requestIn('en'),
      registration,
    })
    expect(pass.locale).toBe(MEXICAN)
    expect(pass.event.title).toBe(SPANISH)
  })

  it('names the event in the language it falls back to in the confirmation', async () => {
    const [confirmation] = await mailTo(member.email)
    expect(confirmation?.text).toContain(SPANISH)
    expect(confirmation?.text).not.toContain(ENGLISH)
  })

  it('names the event in the language it falls back to in a linked guest’s mail', async () => {
    const linked = await createMember('linked')
    await sendLinkedGuestEmail({
      account: linked.id,
      booker: 'Someone',
      booking: registration,
      collection: 'registrations',
      payload,
      req: await requestIn('en'),
    })
    const [told] = await mailTo(linked.email)
    expect(told?.text).toContain(SPANISH)
    expect(told?.text).not.toContain(ENGLISH)
  })

  // Payload falls back one step: a language that falls back to Spanish
  // shows nothing where Spanish has nothing, unless the app lists more
  // languages (`fallbackLocale: ['es', 'en']`).
  it('still confirms a registration for an event with no Spanish title', async () => {
    const start = Date.now() + 600 * HOUR
    const english = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        sessions: [
          {
            capacity: 5,
            endTime: new Date(start + 2 * HOUR).toISOString(),
            startTime: new Date(start).toISOString(),
          },
        ],
        slug: `english-only-${stamp}`,
        title: `English only ${stamp}`,
      } as never,
      overrideAccess: true,
    })) as Event
    const guest = await createMember('english-only')
    const placed = await placeRegistration({
      customerId: guest.id,
      event: english,
      party: [],
      req: await requestIn('en', guest),
      sessionIds: (english.sessions ?? []).map((session) => session.id ?? ''),
      waiverAccepted: true,
    })
    expect(await mailTo(guest.email)).toHaveLength(1)
    const pass = await buildTicketPass({
      payload,
      registration: (await payload.findByID({
        collection: 'registrations',
        depth: 1,
        id: placed.id,
        overrideAccess: true,
      })) as Registration,
    })
    expect(pass.event.title).toBeUndefined()
  })

  describe('at the desk', () => {
    const asMember = () => requestIn(MEXICAN, member)

    it('names the event on the ticket', async () => {
      const code = computeTicketCode(payload.secret, registration.id)
      const ticket = await getCheckIn(await asMember(), {
        code,
        view: 'ticket',
      })
      expect(
        ticket.kind === 'ticket' && ticket.registration.event,
      ).toMatchObject({
        title: SPANISH,
      })
    })

    it('names the event on its list', async () => {
      const desk = await getCheckIn(await asMember(), {
        code: String(event.id),
      })
      expect(desk.kind === 'event' && desk.event.title).toBe(SPANISH)
    })

    it('names the event in its answer', async () => {
      const answer = await getCheckInAnswer(await asMember(), registration.id)
      expect(answer.event.title).toBe(SPANISH)
    })
  })

  describe('the waiver', () => {
    const WAIVER = `Waiver ${stamp}`
    const EXENCION = `Exención ${stamp}`
    let guest: { email: string; id: number | string }
    let placed: Registration

    const body = (text: string) => ({
      root: {
        type: 'root',
        children: [
          {
            type: 'paragraph',
            children: [{ type: 'text', text, version: 1 }],
            version: 1,
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        version: 1,
      },
    })

    beforeAll(async () => {
      const waiver = await payload.create({
        collection: 'legal-documents',
        data: {
          _status: 'published',
          body: body('At my own risk.'),
          effectiveDate: new Date().toISOString(),
          slug: `waiver-${stamp}`,
          title: WAIVER,
          type: 'other',
          version: '1',
        } as never,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'legal-documents',
        data: {
          _status: 'published',
          body: body('Bajo mi propio riesgo.'),
          title: EXENCION,
        } as never,
        id: waiver.id,
        locale: 'es',
        overrideAccess: true,
      })
      const start = Date.now() + 500 * HOUR
      const asking = (await payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          sessions: [
            {
              capacity: 5,
              endTime: new Date(start + 2 * HOUR).toISOString(),
              startTime: new Date(start).toISOString(),
            },
          ],
          slug: `with-waiver-${stamp}`,
          title: `With a waiver ${stamp}`,
          waiver: waiver.id,
        } as never,
        overrideAccess: true,
      })) as Event
      guest = await createMember('waiver')
      placed = await placeRegistration({
        customerId: guest.id,
        event: asking,
        locale: MEXICAN,
        party: [],
        req: await requestIn('en', guest),
        sessionIds: (asking.sessions ?? []).map((session) => session.id ?? ''),
        waiverAccepted: true,
      })
    })

    it('names it on the ticket', async () => {
      const ticket = await getCheckIn(await requestIn(MEXICAN, guest), {
        code: computeTicketCode(payload.secret, placed.id),
        view: 'ticket',
      })
      expect(ticket.kind === 'ticket' && ticket.waiver?.title).toBe(EXENCION)
    })

    it('names it in the desk’s answer', async () => {
      const answer = await getCheckInAnswer(
        await requestIn(MEXICAN, guest),
        placed.id,
      )
      expect(answer.waiver?.title).toBe(EXENCION)
    })

    it('names it in the confirmation', async () => {
      const [confirmation] = await mailTo(guest.email)
      expect(confirmation?.text).toContain(EXENCION)
      expect(confirmation?.text).not.toContain(WAIVER)
    })
  })
})
