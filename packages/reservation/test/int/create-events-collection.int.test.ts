import { createPublicKey } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { jwtVerify } from 'jose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { sql } from '@payloadcms/db-postgres'
import {
  commitTransaction,
  createPayloadRequest,
  getPayload,
  initTransaction,
  killTransaction,
  type Payload,
  type Where,
} from 'payload'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import {
  allocateIncomingPayment,
  getPaymentOptions,
  receiveReport,
  recordIncomingPayments,
  reportPayment,
  SETTLE_PAID_REPORT_TASK,
  suggestAllocations,
  withdrawReport,
  type IncomingPaymentInput,
  type IncomingPaymentRow,
} from '@pravahaone/payload-payment'
import { REFUND_STRIPE_WEBHOOKS } from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'
import { getDayInZone, getInstantInZone } from '@pravahaone/shared/zones'

import config from '../../dev/payload.config'
import { canCheckInGuestsAt } from '../../src/access/predicates'
import { buildEventMail } from '../../src/build-event-mail'
import {
  eventCalendarEndpoint,
  siteCalendarEndpoint,
} from '../../src/endpoints/calendar'
import {
  checkInEndpoint,
  checkInByCodeEndpoint,
  checkInPaymentEndpoint,
  checkInWaiverEndpoint,
  undoCheckInEndpoint,
} from '../../src/endpoints/check-in'
import {
  reservationCheckoutEndpoint,
  registrationCheckoutEndpoint,
} from '../../src/endpoints/checkout'
import { approveRegistrationEndpoint } from '../../src/endpoints/registration-approve'
import { changeRegistrationEndpoint } from '../../src/endpoints/registration-change'
import { requestRegistrationEndpoint } from '../../src/endpoints/registration-request'
import { vouchRegistrationEndpoint } from '../../src/endpoints/registration-vouch'
import { requestReservationEndpoint } from '../../src/endpoints/request-reservation'
import {
  stayHousesEndpoint,
  stayPricingEndpoint,
} from '../../src/endpoints/stay-pricing'
import { ticketQrEndpoint } from '../../src/endpoints/ticket-qr'
import {
  appleWalletEndpoint,
  googleWalletEndpoint,
  walletBadgeEndpoint,
  walletIconEndpoint,
} from '../../src/endpoints/ticket-wallet'
import { cancelVisitorRegistrationEndpoint } from '../../src/endpoints/visitor-registration'
import {
  cancelVisitorStayEndpoint,
  viewVisitorStayEndpoint,
} from '../../src/endpoints/visitor-stay'
import { walkInEndpoint } from '../../src/endpoints/walk-in'
import {
  CANCEL_WITH_EVENT_TASK,
  cancelWithEventTask,
} from '../../src/jobs/cancel-with-event'
import { EXPIRE_CHECKOUT_TASK } from '../../src/jobs/expire-checkout'
import { SYNC_EVENT_TIMEZONES_TASK } from '../../src/jobs/sync-event-timezones-task'
import { buildScanPath } from '../../src/lib/routes'
import { parseTicketCode } from '../../src/lib/ticket'
import { getReservationOptions } from '../../src/options'
import { buildBookingRevenueMetadata } from '../../src/server/build-booking-revenue-metadata'
import { getCalendar } from '../../src/server/calendar'
import {
  getAttendees,
  checkInAttendees,
  REGISTRANT,
} from '../../src/server/check-in'
import {
  createBookingCheckout,
  RESERVATION_STRIPE_WEBHOOKS,
} from '../../src/server/checkout'
import { getCheckIn, getCheckInEvents } from '../../src/server/event-check-in'
import { createEventServer } from '../../src/server/events'
import {
  getCheckInAnswer,
  buildCheckInRegistration,
  getCheckInRows,
  getStayCheckIn,
} from '../../src/server/get-check-in-answer'
import { REGISTRATIONS_TARGET } from '../../src/server/inbox-target'
import {
  bookLinkedStay,
  BOOK_LINKED_STAY_TASK,
  syncLinkedStayParty,
} from '../../src/server/lodging'
import {
  getPaymentReminderTime,
  remindPayment,
} from '../../src/server/payment-reminder'
import {
  promoteWaitlistFor,
  PROMOTION_REASONS,
} from '../../src/server/promotion'
import {
  FULL_FOR_CHECK_IN,
  FULL_FOR_MEMBER,
} from '../../src/server/registration-change'
import {
  getHeldSeats,
  placeRegistration,
  isRegistrationOpen,
} from '../../src/server/registration-placement'
import { remindRegistration } from '../../src/server/reminder'
import { computeStayLinkKey } from '../../src/server/stay-link'
import { placeStay, resolveStayType } from '../../src/server/stay-placement'
import {
  computeTicketCode,
  resolveTicketCode,
  computeTicketCancelKey,
  computeTicketLinkKey,
} from '../../src/server/ticket-code'
import { lockRegistrationToSettle } from '../../src/server/vouch'
import { freezeWaiver } from '../../src/server/waiver'
import { GOOGLE_SAVE_URL } from '../../src/server/wallet/google'
import { buildTicketPass } from '../../src/server/wallet/ticket-pass'
import { createTestWalletOptions } from '../../src/testing'
import type { Event, Registration } from '../../src/types'
import { verifyApplePass } from '../verify-apple-pass'

/**
 * Events and registrations against a real database: placement under
 * capacity, the waitlist and its promotion, one registration per member
 * per event, what a member may edit, and the two endpoints' gates.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/** Stripe as a handler reads it: every payment intent paid by one charge of the given type. */
const stripeThatPaidWith = (type: string) => ({
  paymentIntents: {
    retrieve: async (id: string) => ({
      id,
      latest_charge: {
        created: 1_700_000_000,
        id: `ch_${id}`,
        payment_method_details: { type },
      },
    }),
  },
})

/** The link a registration's message carries: its ticket, with its key. */
const ticketLink = (id: number | string, locale: string): string => {
  const code = computeTicketCode(payload.secret, String(id))
  return `/${locale}/events/check-in/${code}?k=${computeTicketLinkKey(payload.secret, code)}`
}
const HOUR = 60 * 60 * 1000

type User = {
  email: string
  id: number | string
  grants?: { role: string }[] | null
}

/** The roles this site grants per location. */
const PER_LOCATION = new Set([
  'reservation:check-in',
  'reservation:event-coordinator',
  'reservation:stay-coordinator',
])

/**
 * An account holding `roles`; a per-location role is granted at `at`, by
 * default the hall where the suite's events are.
 */
const createUser = async (
  roles: string[],
  { at }: { at?: (number | string)[] } = {},
): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${(roles[0] ?? 'account').replace(':', '-')}-${stamp}-${crypto.randomUUID()}@example.test`,
      password: 'int-test-password-1',
      // A member's own stay or registration needs both names on file.
      familyName: 'Member',
      givenName: 'Int',
      grants: roles.map((role) => ({
        note: 'test',
        role,
        ...(PER_LOCATION.has(role) ? { locations: at ?? [locationId] } : {}),
      })),
    } as never,
    overrideAccess: true,
  })) as User

/** Extends the account's per-location grants to `location` too, on the record and on `user`, which the suite asks as. */
const grantAt = async (location: number | string, user: User) => {
  const { grants } = (await payload.findByID({
    collection: 'users',
    depth: 0,
    id: user.id,
    overrideAccess: true,
  })) as { grants?: { locations?: unknown[]; role: string }[] }
  const updated = (await payload.update({
    collection: 'users',
    data: {
      grants: (grants ?? []).map((grant) =>
        PER_LOCATION.has(grant.role)
          ? { ...grant, locations: [...(grant.locations ?? []), location] }
          : grant,
      ),
    } as never,
    depth: 0,
    id: user.id,
    overrideAccess: true,
  })) as User
  user.grants = updated.grants
}

let admin: User
let locationId: number | string
let waiverId: number | string
let counter = 0

/** A published legal document to stand as the waiver every event and stay type names. */
let waiverCounter = 0
const createWaiver = async (
  status: 'draft' | 'published' = 'published',
): Promise<number | string> => {
  waiverCounter += 1
  const document = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: status,
      body: {
        root: {
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'text',
                  detail: 0,
                  format: 0,
                  mode: 'normal',
                  style: '',
                  text: 'I take part at my own risk.',
                  version: 1,
                },
              ],
              direction: 'ltr',
              format: '',
              indent: 0,
              textFormat: 0,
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
      slug: `waiver-${stamp}-${waiverCounter}`,
      title:
        waiverCounter === 1
          ? `Waiver ${stamp}`
          : `Waiver ${stamp} ${waiverCounter}`,
      type: 'other',
      version: '1.0',
    } as never,
    draft: status === 'draft',
    overrideAccess: true,
  })
  return document.id
}

/**
 * When a session starts. Near dates keep the exact offset, since the
 * deadline tests measure hours to the start; far dates are pinned to
 * 10:00 UTC on the day, so a two-hour session never straddles a UTC
 * midnight and the lodging nights count the same whatever the clock says
 * when the suite runs.
 */
const sessionStart = (startInHours: number, index: number): Date => {
  const exact = new Date(Date.now() + (startInHours + index * 24) * HOUR)
  if (startInHours < 48) return exact
  return new Date(
    Date.UTC(
      exact.getUTCFullYear(),
      exact.getUTCMonth(),
      exact.getUTCDate(),
      10,
    ),
  )
}

/** A published event at the test location, `capacity` seats per session. */
const createEvent = async ({
  attendance = 'any-sessions',
  capacity = 2,
  // The fixtures check people in months ahead; the window's own test sets it.
  checkInOpensMinutesBefore = 60 * 24 * 365,
  location = locationId,
  sessions = 2,
  startInHours = 200,
  status = 'published',
}: {
  attendance?: 'any-sessions' | 'whole-event'
  capacity?: number
  checkInOpensMinutesBefore?: null | number
  location?: number | string
  sessions?: number
  startInHours?: number
  status?: 'draft' | 'published'
} = {}): Promise<Event> => {
  counter += 1
  return payload.create({
    collection: 'events',
    data: {
      _status: status,
      attendance,
      checkInOpensMinutesBefore,
      location,
      sessions: Array.from({ length: sessions }, (_, index) => ({
        capacity,
        endTime: new Date(
          sessionStart(startInHours, index).getTime() + 2 * HOUR,
        ).toISOString(),
        label: `Day ${index + 1}`,
        startTime: sessionStart(startInHours, index).toISOString(),
      })),
      slug: `event-${stamp}-${counter}`,
      title: `Event ${stamp} ${counter}`,
      waiver: waiverId,
    } as never,
    overrideAccess: true,
  })
}

const sessionIds = (event: Event) =>
  (event.sessions ?? []).map((session) => session.id ?? '')

const party = (size: number) =>
  Array.from({ length: size }, (_, index) => ({
    ageGroup: 'adult' as const,
    name: `Guest ${index + 1}`,
  }))

/** Register `user` for the event's sessions through the placement the endpoint uses. */
const register = async (
  user: User,
  event: Event,
  { ids = sessionIds(event), size = 0 }: { ids?: string[]; size?: number } = {},
) =>
  placeRegistration({
    customerId: user.id,
    event,
    party: party(size),
    req: await createPayloadRequest({ user: user as never, payload }),
    sessionIds: ids,
    waiverAccepted: true,
  })

/** Call an endpoint handler the way the REST router would. */
const call = async (
  endpoint: typeof requestRegistrationEndpoint,
  {
    body,
    query,
    routeParams,
    user,
  }: {
    body: unknown
    query?: Record<string, string>
    routeParams?: Record<string, string>
    user: User | null
  },
) => {
  const req = await createPayloadRequest({
    user: (user ?? undefined) as never,
    payload,
  })
  req.data = body as never
  req.routeParams = routeParams ?? {}
  if (query) req.query = query
  try {
    const response = (await endpoint.handler(req)) as Response
    return { body: await response.json(), status: response.status }
  } catch (error) {
    return {
      body: null,
      status: (error as { status?: number }).status ?? 500,
      message: (error as Error).message,
      refusal: (
        error as {
          data?: { refusal?: { key: string; values?: Record<string, unknown> } }
        }
      ).data?.refusal,
    }
  }
}

/**
 * Profile's sweep, run now: a row written at an address an account holds
 * is linked to it. Run by its id, past whatever
 * else the suites have queued.
 */
const sweep = async () => {
  const job = await payload.jobs.queue({
    input: {},
    overrideAccess: true,
    task: 'profileClaimNewRecords',
  } as never)
  await payload.jobs.runByID({ id: job.id, overrideAccess: true })
}

/** Run `work` with `secret` kept as a previous secret, as after a rotation. */
const withPreviousSecret = async <T>(
  secret: string,
  work: () => Promise<T>,
): Promise<T> => {
  const keyring = payload.encryptionKeyring
  payload.encryptionKeyring = {
    ...keyring,
    all: [...keyring.all, { legacyKey: secret }],
  } as never
  try {
    return await work()
  } finally {
    payload.encryptionKeyring = keyring
  }
}

/** A registration as stored, for the facts an endpoint's answer leaves out. */
const storedRegistration = (id: number | string) =>
  payload.findByID({
    collection: 'registrations',
    id,
    depth: 0,
    overrideAccess: true,
  })

/** A visitor's registrations for an event, by the address they gave: their answer names none. */
const visitorsRegistrations = async (event: { id: unknown }, email: string) =>
  (
    await payload.find({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { event: { equals: event.id } },
          { 'guest.email': { equals: email.toLowerCase() } },
        ],
      },
    })
  ).docs as Registration[]

/**
 * An endpoint's answer names accounts by id, or not at all: a populated
 * account (its grants, its verification flag, its tokens) never travels.
 */
const expectNoAccount = (body: unknown) => {
  const text = JSON.stringify(body)
  for (const key of [
    'grants',
    'emailVerified',
    'deletionTokenHash',
    'birthdate',
    'addresses',
  ]) {
    expect(text, `the answer carries an account's ${key}`).not.toContain(
      `"${key}"`,
    )
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  // Stripe as the site's client reads a payment as it stands now: a charge
  // with nothing refunded or disputed, unless a test says otherwise.
  const adapter = getPaymentOptions(payload).processors[0]!
  const client = adapter.client
  adapter.client = () =>
    Object.assign(Object.create(client()), {
      paymentIntents: {
        retrieve: async (id: string) => ({
          id,
          latest_charge: {
            amount_refunded: 0,
            disputed: false,
            id: `ch_${id}`,
          },
        }),
      },
    })
  admin = await createUser(['reservation:administrator'])
  waiverId = await createWaiver()
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `hall-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  locationId = location.id
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('events', () => {
  it('keep their saved versions, published ones included, from a visitor', async () => {
    await expect(
      payload.findVersions({ collection: 'events', overrideAccess: false }),
    ).rejects.toThrow(/not allowed/)
  })

  it('are installed with drafts', () => {
    expect(payload.collections.events).toBeDefined()
    expect(payload.collections.registrations).toBeDefined()
    expect(payload.collections.events!.config.versions?.drafts).toBeTruthy()
    expect(payload.collections.registrations!.config.versions).toBeFalsy()
  })

  it('keep the span of their sessions, and are subscribed to by it', async () => {
    const event = await createEvent({ sessions: 3, startInHours: 300 })
    expect(event.startTime).toBe(event.sessions![0]!.startTime)
    expect(event.endTime).toBe(event.sessions![2]!.endTime)

    const server = createEventServer(async () => payload)
    const pageUrl = (slug: string) => `https://site.example/en/events/${slug}`
    const all = await server.getCalendarEntries({ locale: 'en', pageUrl })
    const mine = all.filter((item) => item.uid.startsWith(`event-${event.id}-`))
    expect(mine).toHaveLength(3)
    expect(mine[0]).toMatchObject({
      cancelled: false,
      location: expect.any(String),
      start: event.sessions![0]!.startTime,
      url: pageUrl(event.slug),
    })
    expect(mine[0]!.summary).toContain('Day 1')
    // This event has no description, so the entry gives the page alone.
    expect(mine[0]!.description).toBe(pageUrl(event.slug))

    // Called off: still sent, said so; and no longer open.
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { cancelled: true } as never,
      overrideAccess: true,
    })
    const one = await server.getCalendarEntries({
      event: event.slug,
      locale: 'en',
      pageUrl,
    })
    expect(one).toHaveLength(3)
    expect(one.every((item) => item.cancelled)).toBe(true)
    // The files say so in the title too, in the reader's language.
    for (const [locale, title] of [
      ['en', `Canceled: ${event.title}: Day 1`],
      ['es', `Cancelado: ${event.title}: Day 1`],
    ] as const) {
      const file = await getCalendar(payload, { event: event.slug, locale })
      const lines = file.ics.replace(/\r\n /g, '').split('\r\n')
      expect(lines).toContain(`SUMMARY:${title}`)
      expect(lines).toContain(`UID:${mine[0]!.uid}`)
      expect(file.name).toBe(`${event.title}: Day 1`)
    }
    const now = await payload.findByID({
      collection: 'events',
      id: event.id,
      overrideAccess: true,
    })
    expect(isRegistrationOpen(now)).toBe(false)

    // A draft is not in anyone's calendar.
    const draft = await createEvent({ status: 'draft' })
    expect(
      (await server.getCalendarEntries({ locale: 'en', pageUrl })).some(
        (item) => item.uid.startsWith(`event-${draft.id}-`),
      ),
    ).toBe(false)

    // The files the plugin serves: the site's, named in the module's words
    // with the site's name; a location's, with its name; one event's, after
    // the event; a draft's, not found.
    const hall = await payload.findByID({
      collection: 'locations',
      id: locationId,
      overrideAccess: true,
    })
    const fetchCalendar = async (
      endpoint: typeof siteCalendarEndpoint,
      { query, slug }: { query?: Record<string, string>; slug?: string },
    ) => {
      const req = await createPayloadRequest({ payload })
      req.query = query ?? {}
      req.routeParams = slug ? { slug } : {}
      try {
        const response = (await endpoint.handler(req)) as Response
        return { status: response.status, text: await response.text() }
      } catch (error) {
        return {
          status: (error as { status?: number }).status ?? 500,
          text: '',
        }
      }
    }
    const site = await fetchCalendar(siteCalendarEndpoint, {
      query: { locale: 'es' },
    })
    expect(site.status).toBe(200)
    expect(site.text).toContain('BEGIN:VCALENDAR')
    expect(site.text).toContain(`UID:event-${event.id}-`)
    expect(site.text).not.toContain(`UID:event-${draft.id}-`)
    expect(site.text).toMatch(/^X-WR-CALNAME:.*: eventos$/m)
    const atHall = await fetchCalendar(siteCalendarEndpoint, {
      query: { locale: 'en', location: (hall as { slug: string }).slug },
    })
    expect(atHall.text).toContain(`X-WR-CALNAME:`)
    expect(atHall.text).toContain((hall as { name: string }).name)
    expect(atHall.text).toContain(`UID:event-${event.id}-`)

    // Named after the location itself, with no event there or many; an address no location has is not found.
    const annex = await payload.create({
      collection: 'locations',
      data: { active: true, name: 'The Annex', slug: `annex-${Date.now()}` },
      locale: 'en',
      overrideAccess: true,
    } as never)
    const annexSlug = (annex as unknown as { slug: string }).slug
    const quiet = await fetchCalendar(siteCalendarEndpoint, {
      query: { locale: 'es', location: annexSlug },
    })
    expect(quiet.status).toBe(200)
    expect(quiet.text).not.toContain('BEGIN:VEVENT')
    expect(quiet.text).toMatch(/^X-WR-CALNAME:.*: eventos en The Annex$/m)
    const roomed = await createEvent({
      location: annex.id,
      startInHours: 400,
    })
    await payload.update({
      collection: 'events',
      data: {
        sessions: roomed.sessions!.map((session) => ({
          ...session,
          place: 'Room 2',
        })),
      },
      id: roomed.id,
      overrideAccess: true,
    } as never)
    const annexed = await fetchCalendar(siteCalendarEndpoint, {
      query: { locale: 'en', location: annexSlug },
    })
    expect(annexed.text).toContain(`UID:event-${roomed.id}-`)
    expect(annexed.text).toMatch(/^X-WR-CALNAME:.*: events at The Annex$/m)
    const moved = await fetchCalendar(siteCalendarEndpoint, {
      query: { location: `${annexSlug}-before` },
    })
    expect(moved.status).toBe(404)

    const ofEvent = await fetchCalendar(eventCalendarEndpoint, {
      slug: event.slug,
    })
    expect(ofEvent.status).toBe(200)
    expect(ofEvent.text).toContain('STATUS:CANCELLED')
    // A name would open the file as a calendar of its own in Outlook.
    expect(ofEvent.text).not.toMatch(/^(X-WR-CAL)?NAME[:;]/m)
    expect(ofEvent.text).not.toContain('REFRESH-INTERVAL')
    expect(ofEvent.text.match(/BEGIN:VEVENT/g)).toHaveLength(3)
    expect(ofEvent.text).toMatch(/^URL[^:\r\n]*:https?:\/\/.*\/en\/events\//m)
    expect(
      (await fetchCalendar(eventCalendarEndpoint, { slug: draft.slug })).status,
    ).toBe(404)
  })

  it('may be named by a post or an album, where the content plugin is installed', async () => {
    const event = await createEvent()
    const body = (text: string) => ({
      root: {
        children: [
          {
            children: [{ format: 0, text, type: 'text', version: 1 }],
            direction: null,
            format: '',
            indent: 0,
            type: 'paragraph',
            version: 1,
          },
        ],
        direction: null,
        format: '',
        indent: 0,
        type: 'root',
        version: 1,
      },
    })
    const post = (title: string, data: Record<string, unknown>) =>
      payload.create({
        collection: 'posts',
        data: {
          content: body(title),
          event: event.id,
          slug: `${title}-${stamp}-${event.id}`.toLowerCase(),
          title,
          ...data,
        } as never,
        overrideAccess: true,
      })
    await post('Report', {
      _status: 'published',
      kind: 'report',
      publishedAt: '2026-02-01T00:00:00.000Z',
    })
    await post('Ahead', {
      _status: 'published',
      publishedAt: '2026-01-01T00:00:00.000Z',
    })
    const { docs } = await payload.find({
      collection: 'posts',
      depth: 0,
      sort: 'title',
      where: { event: { equals: event.id } },
    })
    expect(docs.map((doc) => doc.title)).toEqual(['Ahead', 'Report'])
    expect(
      payload.collections.albums!.config.flattenedFields.map(
        ({ name }) => name,
      ),
    ).toContain('event')
  })
})

describe('a session with no capacity', () => {
  const session = (label: string, capacity?: number) => ({
    ...(capacity === undefined ? {} : { capacity }),
    endTime: new Date(Date.now() + 5002 * HOUR).toISOString(),
    label,
    startTime: new Date(Date.now() + 5000 * HOUR).toISOString(),
  })
  const talk = (registrationOpen: boolean, sessions: unknown[]) =>
    payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        attendance: 'any-sessions',
        location: locationId,
        registrationOpen,
        sessions,
        slug: `talk-${stamp}-${crypto.randomUUID()}`,
        title: `Talk ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    }) as Promise<Event>

  /** What a refused save says of its fields. */
  const refusal = async (save: Promise<unknown>) => {
    try {
      await save
    } catch (error) {
      return (
        (error as { data?: { errors?: { message: string }[] } }).data?.errors ??
        []
      )
        .map((row) => row.message)
        .join(' ')
    }
    return 'saved'
  }

  it('is saved while the event takes no registrations', async () => {
    const saved = await talk(false, [session('Evening talk')])
    expect(saved.sessions![0]!.capacity ?? null).toBeNull()
  })

  it('is refused while the event takes registrations, naming the session', async () => {
    expect(await refusal(talk(true, [session('Evening talk')]))).toMatch(
      /Give the session “Evening talk” a capacity/,
    )
  })

  it('refuses opening registration, naming the session without one', async () => {
    const closed = await talk(false, [
      session('Morning', 20),
      session('Afternoon'),
    ])
    expect(
      await refusal(
        payload.update({
          collection: 'events',
          data: { registrationOpen: true } as never,
          id: closed.id,
          overrideAccess: true,
        }),
      ),
    ).toMatch(/Give the session “Afternoon” a capacity/)
  })

  it('keeps its capacity while a registration holds a place at it', async () => {
    const open = await talk(true, [session('Morning', 20)])
    await register(await createUser([]), open)
    expect(
      await refusal(
        payload.update({
          collection: 'events',
          data: {
            registrationOpen: false,
            sessions: open.sessions!.map((row) => ({ ...row, capacity: null })),
          } as never,
          id: open.id,
          overrideAccess: true,
        }),
      ),
    ).toMatch(/keeps its capacity while registrations \(1\)/)
  })
})

describe('a registration', () => {
  it('is confirmed while the party fits every session, waitlisted after, and one per member', async () => {
    const event = await createEvent({ capacity: 3 })
    const first = await createUser([])
    const second = await createUser([])

    const confirmed = await register(first, event, { size: 1 })
    expect(confirmed.status).toBe('confirmed')
    expect(confirmed.guestCount).toBe(2)
    expect(confirmed.startTime).toBe(event.sessions?.[0]?.startTime)
    expect(confirmed.endTime).toBe(event.sessions?.[1]?.endTime)

    const waitlisted = await register(second, event, { size: 1 })
    expect(waitlisted.status).toBe('waitlisted')

    const held = await getHeldSeats({ event, payload })
    expect([...held.values()]).toEqual([2, 2])

    await expect(register(first, event)).rejects.toThrow(/already registered/)
  })

  it('gives the last seat to one of two members registering at the same moment', async () => {
    // A few rounds, since a race that is lost once can be won by chance.
    for (let round = 0; round < 3; round += 1) {
      const event = await createEvent({ capacity: 1 })
      const [first, second] = await Promise.all([
        createUser([]),
        createUser([]),
      ])
      const outcomes = await Promise.all([
        register(first, event),
        register(second, event),
      ])
      expect(
        outcomes.map((registration) => registration.status).sort(),
      ).toEqual(['confirmed', 'waitlisted'])
    }
  })

  it('counts seats per session, so a party fits the sessions it asks for', async () => {
    const event = await createEvent({ capacity: 2 })
    const [day1, day2] = sessionIds(event)
    const first = await createUser([])
    const second = await createUser([])

    const full = await register(first, event, { ids: [day1!], size: 1 })
    expect(full.status).toBe('confirmed')
    const otherDay = await register(second, event, { ids: [day2!], size: 1 })
    expect(otherDay.status).toBe('confirmed')
  })

  it('must cover every session of a whole-event registration', async () => {
    const event = await createEvent({ attendance: 'whole-event' })
    const member = await createUser([])
    await expect(
      register(member, event, { ids: [sessionIds(event)[0]!] }),
    ).rejects.toThrow(/every session/)
    await expect(register(member, event, { ids: ['missing'] })).rejects.toThrow(
      /no longer exists/,
    )
  })

  it('lets a guest take nothing more once registration has closed, and staff all the same', async () => {
    const event = await createEvent({ capacity: 9, sessions: 3 })
    const priced = await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1000, currency: 'usd', mode: 'fixed' },
      } as never,
      overrideAccess: true,
    })
    const [one, two, three] = sessionIds(priced)
    const member = await createUser([])
    const registration = await register(member, priced, {
      ids: [one!, two!],
      size: 1,
    })
    const change = (body: object, user: User = member) =>
      call(changeRegistrationEndpoint, {
        body,
        routeParams: { id: String(registration.id) },
        user,
      })
    const close = (data: object) =>
      payload.update({
        collection: 'events',
        id: event.id,
        data: data as never,
        overrideAccess: true,
      })
    const closed = 'reservation.refusals.registrationClosed'

    for (const data of [
      { registrationClosesAt: new Date(Date.now() - HOUR).toISOString() },
      { registrationClosesAt: null, registrationOpen: false },
    ]) {
      await close(data)
      // One more person, one more session, and one session for another.
      expect((await change({ party: party(2) })).refusal?.key).toBe(closed)
      expect(
        (await change({ sessionIds: [one, two, three] })).refusal?.key,
      ).toBe(closed)
      expect((await change({ sessionIds: [one, three] })).refusal?.key).toBe(
        closed,
      )
    }

    // One person in the place of another, then fewer sessions and people.
    const swapped = await change({
      party: [{ ageGroup: 'adult', name: 'Someone Else' }],
    })
    expect(swapped.status).toBe(200)
    expect(
      (await storedRegistration(registration.id)).party?.map(
        ({ name }) => name,
      ),
    ).toEqual(['Someone Else'])
    const getAmount = async () =>
      (await storedRegistration(registration.id)).payment?.amountAgreed
    const forTwo = await getAmount()
    expect(forTwo).toBeGreaterThan(0)
    expect((await change({ party: [] })).status).toBe(200)
    expect(await getAmount()).toBe(forTwo! / 2)
    expect((await change({ sessionIds: [one] })).status).toBe(200)

    const staff = await createUser(['reservation:bookings'])
    const added = await change(
      { party: party(2), sessionIds: [one, three] },
      staff,
    )
    expect(added.status).toBe(200)
    expect(added.body.sessions).toHaveLength(2)
  })

  it('refuses a guest a session that is over, and leaves staff free to choose it', async () => {
    const event = await createEvent({ capacity: 5, startInHours: -10 })
    const [over, ahead] = sessionIds(event)
    const member = await createUser([])
    await expect(
      register(member, event, { ids: [over!] }),
    ).rejects.toMatchObject({
      data: { refusal: { key: 'reservation.refusals.sessionOver' } },
    })
    await expect(
      placeRegistration({
        customerId: null,
        event,
        guest: { email: `over-${stamp}@example.test`, name: 'Ada' },
        party: [],
        req: await createPayloadRequest({ payload }),
        sessionIds: [over!],
        waiverAccepted: true,
      }),
    ).rejects.toThrow('That session is over. Choose another.')

    const registration = await register(member, event, { ids: [ahead!] })
    const change = (ids: string[], user: User) =>
      call(changeRegistrationEndpoint, {
        body: { sessionIds: ids },
        routeParams: { id: String(registration.id) },
        user,
      })
    // Staff add it; the guest then keeps what the registration has.
    const staff = await createUser(['reservation:bookings'])
    const added = await change([over!, ahead!], staff)
    expect(added.status).toBe(200)
    expect(added.body.sessions).toHaveLength(2)
    expect((await change([ahead!, over!], member)).refusal?.key).not.toBe(
      'reservation.refusals.sessionOver',
    )

    // An event attended as a whole takes its first day with the rest.
    const whole = await createEvent({
      attendance: 'whole-event',
      startInHours: -10,
    })
    expect((await register(await createUser([]), whole)).status).toBe(
      'confirmed',
    )
  })

  it('leaves a registration its two sessions when the event comes to be attended in one', async () => {
    const event = await createEvent({ capacity: 5 })
    const member = await createUser([])
    const registration = await register(member, event)
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { attendance: 'one-session' } as never,
      overrideAccess: true,
    })
    const [day1, day2] = sessionIds(event)
    const change = (body: object, user: User = member) =>
      call(changeRegistrationEndpoint, {
        body,
        routeParams: { id: String(registration.id) },
        user,
      })

    // The party alone, as the member's dialog and the panel send it: with no
    // session named, and with the two it holds.
    const grown = await change({ party: party(1) })
    expect(grown.status).toBe(200)
    expect(grown.body.sessions).toHaveLength(2)
    const staff = await createUser(['reservation:bookings'])
    const byStaff = await change(
      { party: party(2), sessionIds: [day2, day1] },
      staff,
    )
    expect(byStaff.status).toBe(200)
    expect(byStaff.body.sessions).toHaveLength(2)

    // A change of its sessions comes down to one, and stays there.
    const one = await change({ sessionIds: [day2] })
    expect(one.status).toBe(200)
    expect(one.body.sessions).toHaveLength(1)
    const back = await change({ sessionIds: [day1, day2] })
    expect(back.refusal?.key).toBe('reservation.refusals.oneSessionOnly')
  })

  it('lets staff give a registration several sessions of an event attended in one, with a reason', async () => {
    const event = await createEvent({ capacity: 5 })
    const one = await payload.update({
      collection: 'events',
      id: event.id,
      data: { attendance: 'one-session' } as never,
      overrideAccess: true,
    })
    const member = await createUser([])
    const [day1, day2] = sessionIds(one)
    const registration = await register(member, one, { ids: [day1!] })
    const change = (body: object, user: User) =>
      call(changeRegistrationEndpoint, {
        body,
        routeParams: { id: String(registration.id) },
        user,
      })
    const both = { sessionIds: [day1, day2], severalSessions: true }

    // Never the member, with or without a reason.
    expect(
      (await change({ ...both, reason: 'I help at both' }, member)).refusal
        ?.key,
    ).toBe('reservation.refusals.oneSessionOnly')
    // Staff are asked for the reason, which is recorded.
    const staff = await createUser(['reservation:bookings'])
    expect((await change(both, staff)).refusal?.key).toBe(
      'reservation.refusals.checkIn.severalSessionsReasonNeeded',
    )
    // A reason alone, typed for something else, does not ask for several.
    const unasked = await change(
      { reason: 'Room for one more', sessionIds: both.sessionIds },
      staff,
    )
    expect(unasked.refusal?.key).toBe('reservation.refusals.oneSessionOnly')
    const given = await change(
      { ...both, reason: 'Volunteer, helps at both' },
      staff,
    )
    expect(given.status).toBe(200)
    expect(given.body.sessions).toHaveLength(2)
    const recorded = async () =>
      (
        await payload.findByID({
          collection: 'registrations',
          depth: 0,
          id: registration.id,
          overrideAccess: true,
        })
      ).overrideReason
    expect(await recorded()).toBe('Volunteer, helps at both')

    // The member keeps them through a change of the party, and may give one up.
    const grown = await change({ party: party(1) }, member)
    expect(grown.status).toBe(200)
    expect(grown.body.sessions).toHaveLength(2)
    expect(await recorded()).toBe('Volunteer, helps at both')
    const fewer = await change({ sessionIds: [day2] }, member)
    expect(fewer.body.sessions).toHaveLength(1)
  })

  it('makes a registration only through the request, never by a member’s create on the collection', async () => {
    const event = await createEvent({ capacity: 1 })
    const member = await createUser([])
    const [first] = event.sessions ?? []
    // What a script posting to `/api/registrations` could send: a confirmed seat,
    // paid for, past the price and the capacity the request checks.
    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          customer: member.id,
          event: event.id,
          party: [],
          payment: { amountAgreed: 0, currency: 'usd' },
          sessions: [
            {
              endTime: first?.endTime,
              session: first?.id ?? '',
              startTime: first?.startTime,
            },
          ],
          status: 'confirmed',
          waiver: { accepted: true },
        } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('holds a registration staff make in the admin to the placement’s rules', async () => {
    const event = await createEvent({ capacity: 1 })
    await payload.update({
      collection: 'events',
      data: { largestParty: 2 } as never,
      id: event.id,
      overrideAccess: true,
    })
    const [first, second] = event.sessions ?? []
    const staff = await createUser(['reservation:bookings'])
    const taken = await createUser([])
    await register(taken, event, { ids: [first!.id!] })
    const byHand = (
      data: Record<string, unknown>,
      context?: Record<string, unknown>,
    ) =>
      payload.create({
        collection: 'registrations',
        ...(context ? { context } : {}),
        data: {
          event: event.id,
          party: [],
          // Times typed by hand, which the event's replace.
          sessions: [
            {
              endTime: '2030-01-01T02:00:00.000Z',
              session: first!.id,
              startTime: '2030-01-01T00:00:00.000Z',
            },
          ],
          status: 'confirmed',
          waiver: { accepted: true },
          ...data,
        } as never,
        overrideAccess: false,
        user: staff as never,
      })

    // No seat left in the first session.
    await expect(
      byHand({ customer: (await createUser([])).id }),
    ).rejects.toThrow(/does not fit/)
    const waiting = await byHand({
      customer: (await createUser([])).id,
      status: 'waitlisted',
    })
    expect(waiting.sessions![0]!.startTime).toBe(first!.startTime)
    expect(waiting.startTime).toBe(first!.startTime)
    // One per member per event.
    await expect(
      byHand({
        customer: taken.id,
        sessions: [{ session: second!.id }],
        status: 'waitlisted',
      }),
    ).rejects.toThrow(/already registered/)
    // A session named twice.
    await expect(
      byHand({
        customer: (await createUser([])).id,
        sessions: [{ session: second!.id }, { session: second!.id }],
      }),
    ).rejects.toThrow(/no longer exists/)
    // Past the event's party limit, with no reason.
    await expect(
      byHand({
        customer: (await createUser([])).id,
        party: party(2),
        sessions: [{ session: second!.id }],
      }),
    ).rejects.toThrow(/larger than the event allows/)
    const fits = await byHand({
      customer: (await createUser([])).id,
      sessions: [{ session: second!.id }],
    })
    expect(fits.status).toBe('confirmed')
    // An import that passes the module's own flag is taken as it is.
    const imported = await byHand(
      { customer: (await createUser([])).id },
      { skipRegistrationHooks: true },
    )
    expect(imported.status).toBe('confirmed')
  })

  it('confirms a registration staff edit by hand only where its party fits, or with a new reason', async () => {
    const event = await createEvent({ capacity: 2 })
    const staff = await createUser(['reservation:bookings'])
    const first = await register(await createUser([]), event, { size: 1 })
    const second = await register(await createUser([]), event)
    expect(second.status).toBe('waitlisted')
    const edit = (id: number | string, data: Record<string, unknown>) =>
      payload.update({
        collection: 'registrations',
        id,
        data: data as never,
        depth: 0,
        overrideAccess: false,
        user: staff as never,
      })
    const waitingByHand = async () =>
      payload.create({
        collection: 'registrations',
        data: {
          customer: (await createUser([])).id,
          event: event.id,
          party: [],
          sessions: sessionIds(event).map((session) => ({ session })),
          status: 'waitlisted',
          waiver: { accepted: true },
        } as never,
        overrideAccess: false,
        user: staff as never,
      })

    // Full: the edit is refused and the registration keeps its place.
    await expect(edit(second.id, { status: 'confirmed' })).rejects.toThrow(
      /Keep its status/,
    )
    expect((await storedRegistration(second.id)).status).toBe('waitlisted')
    // A reason already on it, sent back as a form sends it, is not one.
    await payload.update({
      collection: 'registrations',
      id: second.id,
      context: { skipRegistrationHooks: true },
      data: { overrideReason: 'Party past the limit' },
      overrideAccess: true,
    })
    await expect(
      edit(second.id, {
        overrideReason: 'Party past the limit',
        status: 'confirmed',
      }),
    ).rejects.toThrow(/Keep its status/)
    expect((await storedRegistration(second.id)).status).toBe('waitlisted')

    // A cancellation promotes the waitlist; a seat is left, and one
    // waiting by hand fits it.
    await edit(first.id, { status: 'cancelled' })
    expect((await storedRegistration(second.id)).status).toBe('confirmed')
    const third = await waitingByHand()
    expect((await edit(third.id, { status: 'confirmed' })).status).toBe(
      'confirmed',
    )
    // Full again; a new reason confirms it over capacity, on the record.
    const fourth = await waitingByHand()
    await expect(edit(fourth.id, { status: 'confirmed' })).rejects.toThrow(
      /Keep its status/,
    )
    const over = await edit(fourth.id, {
      overrideReason: 'Speaker',
      status: 'confirmed',
    })
    expect(over.status).toBe('confirmed')
    expect((await storedRegistration(fourth.id)).override?.by).toBe(staff.id)

    // An event called off confirms no one, with a reason or without.
    const fifth = await waitingByHand()
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { cancelled: true } as never,
      overrideAccess: true,
    })
    await expect(
      edit(fifth.id, { overrideReason: 'Speaker', status: 'confirmed' }),
    ).rejects.toThrow(/not open/)
  })

  it('confirms no more by hand in one bulk edit than the seats left', async () => {
    const event = await createEvent({ capacity: 2 })
    const staff = await createUser(['reservation:bookings'])
    await register(await createUser([]), event)
    const waiting = []
    for (let index = 0; index < 3; index += 1) {
      waiting.push(
        await payload.create({
          collection: 'registrations',
          data: {
            customer: (await createUser([])).id,
            event: event.id,
            party: [],
            sessions: sessionIds(event).map((session) => ({ session })),
            status: 'waitlisted',
            waiver: { accepted: true },
          } as never,
          overrideAccess: false,
          user: staff as never,
        }),
      )
    }
    const ids = waiting.map((registration) => registration.id)

    const result = await payload.update({
      collection: 'registrations',
      data: { status: 'confirmed' } as never,
      depth: 0,
      overrideAccess: false,
      user: staff as never,
      where: { id: { in: ids } },
    })
    expect(result.errors).toHaveLength(2)
    const statuses = await Promise.all(
      ids.map(async (id) => (await storedRegistration(id)).status),
    )
    expect(statuses.filter((status) => status === 'confirmed')).toHaveLength(1)
  })

  it('lets a member change only the party or cancel; sessions and other statuses are not theirs', async () => {
    const event = await createEvent({ capacity: 3 })
    const member = await createUser([])
    const registration = await register(member, event)
    const asMember = { overrideAccess: false, user: member as never }

    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { sessions: registration.sessions?.slice(0, 1) } as never,
        ...asMember,
      }),
    ).rejects.toThrow(/Only a cancellation/)
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { status: 'attended' } as never,
        ...asMember,
      }),
    ).rejects.toThrow(/only be canceled/)
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { party: party(2) } as never,
        ...asMember,
      }),
    ).rejects.toThrow(/Only a cancellation/)

    // The party grows through the change endpoint, which counts seats.
    const grown = await call(changeRegistrationEndpoint, {
      body: { party: party(2) },
      routeParams: { id: String(registration.id) },
      user: member,
    })
    expect(grown.status).toBe(200)
    expect(grown.body.guestCount).toBe(3)

    const cancelled = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'cancelled' } as never,
      ...asMember,
    })
    expect(cancelled.status).toBe('cancelled')
  })

  it("holds a member to the event's deadline, then its location's, for cancelling", async () => {
    const byLocation = await createEvent({ startInHours: 4 })
    const member = await createUser([])
    const soon = await register(member, byLocation)
    await expect(
      payload.update({
        collection: 'registrations',
        id: soon.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/6 hours/)

    const byEvent = await createEvent({ startInHours: 4 })
    await payload.update({
      collection: 'events',
      id: byEvent.id,
      data: { selfServiceDeadlineHours: 2 } as never,
      overrideAccess: true,
    })
    const inTime = await register(member, byEvent)
    const cancelled = await payload.update({
      collection: 'registrations',
      id: inTime.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: false,
      user: member as never,
    })
    expect(cancelled.status).toBe('cancelled')
  })

  it('lets a member withdraw a registration that holds no place, inside the deadline', async () => {
    // The location's deadline is six hours; the event starts in four.
    const event = await createEvent({ capacity: 1, startInHours: 4 })
    await register(await createUser([]), event)
    const cancel = (id: number | string, user: User) =>
      payload.update({
        collection: 'registrations',
        data: { status: 'cancelled' } as never,
        id,
        overrideAccess: false,
        user: user as never,
      })
    const waiting = await createUser([])
    const waitlisted = await register(waiting, event)
    expect(waitlisted.status).toBe('waitlisted')
    expect((await cancel(waitlisted.id, waiting)).status).toBe('cancelled')

    const vouched = await createUser([])
    const pending = await register(
      vouched,
      await createEvent({ capacity: 5, startInHours: 4 }),
    )
    await payload.update({
      collection: 'registrations',
      context: { skipRegistrationHooks: true },
      data: { status: 'pending' } as never,
      id: pending.id,
      overrideAccess: true,
    })
    expect((await cancel(pending.id, vouched)).status).toBe('cancelled')
  })

  it("holds a member's own change of party or sessions to the deadline, and not staff's", async () => {
    // The location's deadline is six hours; the event starts in four.
    const event = await createEvent({ capacity: 5, startInHours: 4 })
    const member = await createUser([])
    const registration = await register(member, event)
    const routeParams = { id: String(registration.id) }
    const late = await call(changeRegistrationEndpoint, {
      body: { party: party(1) },
      routeParams,
      user: member,
    })
    expect(late.status).toBe(400)
    expect(late.refusal?.key).toBe(
      'reservation.refusals.tooLateToChangeRegistration',
    )
    expect(late.message).toMatch(/6 hours/)
    const dropped = await call(changeRegistrationEndpoint, {
      body: { sessionIds: [sessionIds(event)[0]] },
      routeParams,
      user: member,
    })
    expect(dropped.status).toBe(400)
    expect(
      ((await storedRegistration(registration.id)) as Registration).guestCount,
    ).toBe(1)

    const byStaff = await call(changeRegistrationEndpoint, {
      body: { party: party(1) },
      routeParams,
      user: await createUser(['reservation:bookings']),
    })
    expect(byStaff.status).toBe(200)
    expect(byStaff.body.guestCount).toBe(2)
  })

  it('promotes the waitlist in order of arrival when a cancellation frees seats', async () => {
    const event = await createEvent({ capacity: 2 })
    const holder = await createUser([])
    const big = await createUser([])
    const small = await createUser([])

    const held = await register(holder, event, { size: 1 })
    const needsTwo = await register(big, event, { size: 1 })
    const needsOne = await register(small, event)
    expect([needsTwo.status, needsOne.status]).toEqual([
      'waitlisted',
      'waitlisted',
    ])

    await payload.update({
      collection: 'registrations',
      id: held.id,
      data: { status: 'cancelled' } as never,
      user: admin as never,
      overrideAccess: true,
    })

    const promoted = await payload.findByID({
      collection: 'registrations',
      id: needsTwo.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(promoted.status).toBe('confirmed')
    expect(promoted.overrideReason).toMatch(/waitlist/)
    // The platform promoted it: nobody is named.
    expect(promoted.override?.by ?? null).toBeNull()
    expect(promoted.override?.at).toBeTruthy()
    const stillWaiting = await payload.findByID({
      collection: 'registrations',
      id: needsOne.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stillWaiting.status).toBe('waitlisted')

    const reopened = await register(holder, event)
    expect(reopened.id).toBe(held.id)
    expect(reopened.status).toBe('waitlisted')
  })

  it('lets the waitlist into seats two cancellations at once free together', async () => {
    const event = await createEvent({ capacity: 2 })
    const first = await register(await createUser([]), event)
    const second = await register(await createUser([]), event)
    const needsTwo = await register(await createUser([]), event, { size: 1 })
    expect(needsTwo.status).toBe('waitlisted')

    // Each cancellation alone frees one seat, too few for the party; only
    // the second to count, seeing the first's, may let it in.
    await Promise.all(
      [first, second].map(({ id }) =>
        payload.update({
          collection: 'registrations',
          id,
          data: { status: 'cancelled' } as never,
          depth: 0,
          overrideAccess: true,
        }),
      ),
    )
    const promoted = await payload.findByID({
      collection: 'registrations',
      id: needsTwo.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(promoted.status).toBe('confirmed')
  })

  it('promotes the waitlist when a published save raises the capacity, not a draft', async () => {
    const event = await createEvent({ capacity: 1, sessions: 1 })
    const holder = await createUser([])
    const first = await createUser([])
    const second = await createUser([])
    await register(holder, event)
    const waitingFirst = await register(first, event)
    const waitingSecond = await register(second, event)
    expect([waitingFirst.status, waitingSecond.status]).toEqual([
      'waitlisted',
      'waitlisted',
    ])

    const raised = (event.sessions ?? []).map((session) => ({
      ...session,
      capacity: 2,
    }))
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { sessions: raised } as never,
      draft: true,
      user: admin as never,
      overrideAccess: true,
    })
    const afterDraft = await payload.findByID({
      collection: 'registrations',
      id: waitingFirst.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(afterDraft.status).toBe('waitlisted')

    await payload.update({
      collection: 'events',
      id: event.id,
      data: { _status: 'published', sessions: raised } as never,
      user: admin as never,
      overrideAccess: true,
    })
    const promoted = await payload.findByID({
      collection: 'registrations',
      id: waitingFirst.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(promoted.status).toBe('confirmed')
    expect(promoted.overrideReason).toMatch(/capacity was raised/)
    const stillWaiting = await payload.findByID({
      collection: 'registrations',
      id: waitingSecond.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stillWaiting.status).toBe('waitlisted')

    const held = await getHeldSeats({ event, payload })
    expect(held.get(sessionIds(event)[0]!)).toBe(2)
  })
})

describe('the endpoints', () => {
  it('take a request from a member, or a visitor who names themselves, for an open event', async () => {
    const draft = await createEvent({ status: 'draft' })
    const member = await createUser([])
    const body = { eventId: draft.id, party: [], sessionIds: sessionIds(draft) }

    // A visitor says who they are before anything else is read.
    const anonymous = await call(requestRegistrationEndpoint, {
      body,
      user: null,
    })
    expect(anonymous.status).toBe(400)
    expect(anonymous.refusal?.key).toBe(
      'reservation.refusals.visitorDetailsNeeded',
    )
    const guest = {
      email: `drafted-${stamp}@example.test`,
      name: 'Vee Visitor',
    }
    expect(
      (
        await call(requestRegistrationEndpoint, {
          body: { ...body, guest },
          user: null,
        })
      ).status,
    ).toBe(400)
    expect(
      (await call(requestRegistrationEndpoint, { body, user: member })).status,
    ).toBe(400)

    const open = await createEvent()
    const placed = await call(requestRegistrationEndpoint, {
      body: {
        eventId: open.id,
        party: [{ ageGroup: 'adult', name: 'Plus one' }],
        sessionIds: sessionIds(open),
        waiverAccepted: true,
      },
      user: member,
    })
    expect(placed.status).toBe(201)
    expect(placed.body.status).toBe('confirmed')
    expect(placed.body.guestCount).toBe(2)

    const nameless = await call(requestRegistrationEndpoint, {
      body: {
        eventId: open.id,
        party: [{ ageGroup: 'adult' }],
        sessionIds: sessionIds(open),
        waiverAccepted: true,
      },
      user: await createUser([]),
    })
    expect(nameless.status).toBe(400)
  })

  it('register a visitor as the guest they name, one registration per address, and mail them', async () => {
    const event = await createEvent({ capacity: 5 })
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const address = `visitor-${stamp}@example.test`
      const ask = (email: string, name = 'Vee Visitor') =>
        call(requestRegistrationEndpoint, {
          body: {
            eventId: event.id,
            guest: { email: email.toUpperCase(), name, phone: '312 555 0100' },
            locale: 'es',
            party: party(1),
            sessionIds: sessionIds(event),
            waiverAccepted: true,
          },
          user: null,
        })
      const placed = await ask(address)
      expect(placed.status).toBe(201)
      // Nothing of the registration: it goes by mail.
      expect(placed.body).toEqual({ sent: true })
      const stored = (await visitorsRegistrations(event, address))[0]!
      expect(stored).toMatchObject({
        guest: { email: address, locale: 'es', name: 'Vee Visitor' },
        guestCount: 2,
      })
      expect(stored.customer ?? null).toBeNull()
      expect(stored.bookedBy ?? null).toBeNull()

      // One registration per address, as a member holds one per event,
      // and a member signed out is still the member.
      // An address that holds a registration answers as a new one does, and
      // its mailbox is sent that registration again, once a day.
      const again = await ask(address, 'Someone Else')
      expect(again.status).toBe(placed.status)
      expect(again.body).toEqual(placed.body)
      expect(await visitorsRegistrations(event, address)).toHaveLength(1)
      await deliverQueuedMail(payload)
      expect(await mailTo(sinkDir, address)).toHaveLength(2)
      await ask(address, 'Someone Else')
      await deliverQueuedMail(payload)
      expect(await mailTo(sinkDir, address)).toHaveLength(2)
      expect((await ask(`other-${address}`)).status).toBe(201)
      const member = await createUser([])
      await register(member, event)
      const asMember = await ask(member.email)
      expect(asMember.status).toBe(placed.status)
      expect(asMember.body).toEqual(placed.body)
      expect(await visitorsRegistrations(event, member.email)).toHaveLength(0)

      // Their confirmation carries the ticket, and its link is how they come
      // back, with the key that cancels it; nothing sends them to account
      // pages they do not have.
      const [confirmation] = await mailTo(sinkDir, address)
      const code = computeTicketCode(payload.secret, stored!.id)
      expect(confirmation?.text).toContain(code)
      expect(confirmation?.text).toContain(
        computeTicketLinkKey(payload.secret, code),
      )
      expect(confirmation?.text).toContain(
        computeTicketCancelKey(payload.secret, code),
      )
      expect(confirmation?.text).not.toMatch(/account\/registrations/)
    } finally {
      mail.sink = previousSink
    }
  })

  /** `count` visitors at once name `address`, which holds a registration for `event`. */
  const requestRegistrations = async (
    event: Event,
    address: string,
    count = 3,
  ) => {
    const answers = await slowKvReads(() =>
      Promise.all(
        Array.from({ length: count }, () =>
          call(requestRegistrationEndpoint, {
            body: {
              eventId: event.id,
              guest: { email: address, name: 'Bea Burst' },
              party: [],
              sessionIds: sessionIds(event),
              waiverAccepted: true,
            },
            user: null,
          }),
        ),
      ),
    )
    expect(answers).not.toBe('no answer')
    return answers as Awaited<ReturnType<typeof call>>[]
  }

  it('answer every visitor who names a registered address at once the same, the first time it is named again', async () => {
    const event = await createEvent({ capacity: 5 })
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-first-burst-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const address = `first-burst-${stamp}@example.test`
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email: address, name: 'Bea Burst' },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(placed.status).toBe(201)
      const answers = await requestRegistrations(event, address)
      expect(answers.map((answer) => answer.status)).toEqual([201, 201, 201])
      expect(answers.map((answer) => answer.body)).toEqual([
        { sent: true },
        { sent: true },
        { sent: true },
      ])
      // The confirmation, then the registration sent again once.
      expect(await mailTo(sinkDir, address)).toHaveLength(2)
    } finally {
      mail.sink = previousSink
    }
  })

  it('mail a registered address its registration once a day, however many name it at once', async () => {
    const event = await createEvent({ capacity: 5 })
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-burst-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const address = `burst-${stamp}@example.test`
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email: address, name: 'Bea Burst' },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(placed.status).toBe(201)
      const [registration] = await visitorsRegistrations(event, address)
      // Sent again more than a day ago, so the next one is due.
      await payload.kv.set(
        `reservation:held-registration:${registration!.id}`,
        {
          at: 0,
        },
      )
      const answers = await requestRegistrations(event, address)
      expect(answers.map((answer) => answer.body)).toEqual([
        { sent: true },
        { sent: true },
        { sent: true },
      ])
      // The confirmation, then the registration sent again once.
      expect(await mailTo(sinkDir, address)).toHaveLength(2)
    } finally {
      mail.sink = previousSink
    }
  })

  it('mail a registered address once when a dozen name it at once, and answer them all', async () => {
    const event = await createEvent({ capacity: 5 })
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-dozen-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const address = `dozen-${stamp}@example.test`
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email: address, name: 'Bea Burst' },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(placed.status).toBe(201)
      const [registration] = await visitorsRegistrations(event, address)
      await payload.kv.set(
        `reservation:held-registration:${registration!.id}`,
        {
          at: 0,
        },
      )
      // More than the database pool's connections, every one waiting on
      // the same registration.
      const answers = await requestRegistrations(event, address, 12)
      expect(answers.map((answer) => answer.status)).toEqual(
        Array.from({ length: 12 }, () => 201),
      )
      expect(await mailTo(sinkDir, address)).toHaveLength(2)
    } finally {
      mail.sink = previousSink
    }
  })

  it("let a visitor cancel by their mail's cancel key, within the deadline, and nobody with the ticket's view key", async () => {
    const visit = async (event: Event, email: string) => {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email, name: 'Vee Visitor' },
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(placed.status).toBe(201)
      const [registration] = await visitorsRegistrations(event, email)
      const code = computeTicketCode(payload.secret, registration!.id)
      return {
        id: String(registration!.id),
        key: computeTicketCancelKey(payload.secret, code),
        viewKey: computeTicketLinkKey(payload.secret, code),
      }
    }
    const cancel = (id: string, key: string) =>
      call(cancelVisitorRegistrationEndpoint, {
        body: null,
        query: { key },
        routeParams: { id },
        user: null,
      })

    const far = await visit(
      await createEvent({ capacity: 5 }),
      `far-${stamp}@example.test`,
    )
    expect((await cancel(far.id, 'not-the-key')).status).toBe(404)
    // The view key, which a shared pass carries, opens the ticket only.
    expect((await cancel(far.id, far.viewKey)).status).toBe(404)
    // Another registration's key opens nothing.
    const other = await visit(
      await createEvent({ capacity: 5 }),
      `other-${stamp}@example.test`,
    )
    expect((await cancel(far.id, other.key)).status).toBe(404)
    expect(((await storedRegistration(far.id)) as Registration).status).toBe(
      'confirmed',
    )

    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-cancel-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    await deliverQueuedMail(payload)
    mail.sink = sinkDir
    const cancelled = await cancel(far.id, far.key).finally(async () => {
      await deliverQueuedMail(payload)
      mail.sink = previousSink
    })
    expect(cancelled.status).toBe(200)
    // Staff are told it was the guest, by their link.
    const notice = (await mailTo(sinkDir, admin.email)).find((told) =>
      told.subject.startsWith('Registration canceled'),
    )
    expect(notice?.text).toContain('The guest, by the link in their mail')
    expect(String(cancelled.body.id)).toBe(far.id)
    expect(cancelled.body.status).toBe('cancelled')
    expect(((await storedRegistration(far.id)) as Registration).status).toBe(
      'cancelled',
    )

    // Inside the location's six hours, as a member is held.
    const soon = await visit(
      await createEvent({ capacity: 5, startInHours: 4 }),
      `soon-${stamp}@example.test`,
    )
    const late = await cancel(soon.id, soon.key)
    expect(late.status).toBe(400)
    expect(late.refusal?.key).toBe(
      'reservation.refusals.tooLateToCancelRegistration',
    )
  })

  it('gives the seat back when Stripe makes no payment page after the answer, so the retry is placed', async () => {
    const event = await createEvent({ capacity: 5 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    let down = true
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async () => {
                  if (down) throw new Error('Stripe is unreachable')
                  return {
                    id: `cs_retry_${stamp}`,
                    url: 'https://checkout.test/retry',
                  }
                },
                retrieve: async () => ({ status: 'expired' }),
              },
            },
          }) as never,
      },
    ]
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    const later: (() => Promise<void>)[] = []
    mail.afterResponse = (task) => {
      later.push(task)
    }
    const runDeferredTasks = async () => {
      for (const task of later.splice(0)) await task()
    }
    const logged = vi.spyOn(payload.logger, 'error')
    try {
      const body = {
        eventId: priced.id,
        guest: {
          email: `retry-visitor-${stamp}@example.test`,
          name: 'Rae Retry',
        },
        party: [],
        sessionIds: sessionIds(priced),
        waiverAccepted: true,
      }
      // The visitor's answer is out before the registration is placed and
      // Stripe asked, so it is the same; the failure is logged and the
      // seat goes back.
      const failed = await call(requestRegistrationEndpoint, {
        body,
        user: null,
      })
      expect(failed.status).toBe(201)
      expect(failed.body).toEqual({ sent: true })
      expect(await visitorsRegistrations(priced, body.guest.email)).toEqual([])
      await runDeferredTasks()
      const [held] = await visitorsRegistrations(priced, body.guest.email)
      expect(
        ((await storedRegistration(held!.id)) as Registration).status,
      ).toBe('cancelled')
      expect(logged).toHaveBeenCalledWith(
        expect.objectContaining({
          err: expect.objectContaining({ message: 'Stripe is unreachable' }),
          registrationId: held!.id,
        }),
      )

      down = false
      const placed = await call(requestRegistrationEndpoint, {
        body,
        user: null,
      })
      expect(placed.status).toBe(201)
      expect(placed.body).toEqual({ sent: true })
      await runDeferredTasks()
      const [placedNow] = await visitorsRegistrations(priced, body.guest.email)
      expect(placedNow?.status).toBe('confirmed')
      expect(placedNow?.payment?.checkoutId).toBe(`cs_retry_${stamp}`)

      // A member is answered once Stripe has, and is told it failed.
      down = true
      const member = await createUser([])
      const refused = await call(requestRegistrationEndpoint, {
        body: { ...body, guest: undefined },
        user: member,
      })
      expect(refused.status).toBe(500)
      const [memberRegistration] = (
        await payload.find({
          collection: 'registrations',
          depth: 0,
          overrideAccess: true,
          where: {
            and: [
              { event: { equals: priced.id } },
              { customer: { equals: member.id } },
            ],
          },
        })
      ).docs
      expect(memberRegistration?.status).toBe('cancelled')
    } finally {
      await runDeferredTasks()
      logged.mockRestore()
      mail.afterResponse = previous
      options.processors = adapters
    }
  })

  it('answer a visitor before Stripe makes the page, whether or not the address is registered', async () => {
    const priced = (await payload.update({
      collection: 'events',
      id: (await createEvent({ capacity: 5 })).id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-person',
        },
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    // Stripe answers only when the test says so.
    let release: (session: { id: string; url: string }) => void = () => {}
    const held = new Promise<{ id: string; url: string }>((resolve) => {
      release = resolve
    })
    let created = 0
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: () => {
                  created += 1
                  return held
                },
                expire: async () => ({}),
                retrieve: async (id: string) => ({
                  amount_total: 1000,
                  id,
                  status: 'open',
                  url: 'https://checkout.test/held',
                }),
              },
            },
          }) as never,
      },
    ]
    // Next's `after`, started at once: the worst case for the answer.
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    const running: Promise<void>[] = []
    mail.afterResponse = (task) => {
      running.push(task())
    }
    const late = Symbol('no answer while Stripe was held')
    const answered = <T>(asked: Promise<T>) =>
      Promise.race([
        asked,
        new Promise<typeof late>((resolve) =>
          setTimeout(() => resolve(late), 10_000),
        ),
      ])
    const address = `held-visitor-${stamp}@example.test`
    const ask = () =>
      call(requestRegistrationEndpoint, {
        body: {
          eventId: priced.id,
          guest: { email: address, name: 'Hal Held' },
          party: [],
          sessionIds: sessionIds(priced),
          waiverAccepted: true,
        },
        user: null,
      })
    try {
      const placed = await answered(ask())
      expect(placed === late ? 'no answer' : placed.body).toEqual({
        sent: true,
      })
      // Asked again while Stripe holds the page under the registration's
      // lock: the registered address is answered all the same.
      await vi.waitFor(() => expect(created).toBe(1), { timeout: 30_000 })
      const again = await answered(ask())
      expect(again === late ? 'no answer' : again.body).toEqual({
        sent: true,
      })
      const [registration] = await visitorsRegistrations(priced, address)
      expect(registration?.status).toBe('confirmed')
      expect(registration?.payment?.checkoutId ?? null).toBeNull()

      // The page is stored once Stripe makes it, and the ticket's Pay
      // opens that one rather than another.
      release({ id: `cs_held_${stamp}`, url: 'https://checkout.test/held' })
      await Promise.all(running)
      expect(created).toBe(1)
      expect(
        (await storedRegistration(registration!.id))?.payment?.checkoutId,
      ).toBe(`cs_held_${stamp}`)
      const code = computeTicketCode(payload.secret, registration!.id)
      const paid = await call(registrationCheckoutEndpoint, {
        body: { key: computeTicketLinkKey(payload.secret, code), locale: 'en' },
        routeParams: { id: String(registration!.id) },
        user: null,
      })
      expect(paid.body).toEqual({ url: 'https://checkout.test/held' })
      expect(created).toBe(1)
    } finally {
      release({ id: `cs_held_${stamp}`, url: 'https://checkout.test/held' })
      await Promise.allSettled(running)
      mail.afterResponse = previous
      options.processors = adapters
    }
  })

  it('place a visitor on an event with no bed after the answer, whether or not the address is registered', async () => {
    const event = await createEvent({ capacity: 5 })
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-after-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    const previousAfter = mail.afterResponse
    mail.sink = sinkDir
    const getMailSentTo = (to: string) =>
      readdirSync(sinkDir)
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter((sent: { to: string }) => sent.to === to)
    const ask = (email: string) =>
      call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email, name: 'Ada After' },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
    const registered = `after-registered-${stamp}@example.test`
    const fresh = `after-new-${stamp}@example.test`
    // Next's `after`, held until the test runs what was left.
    const tasks: (() => Promise<void>)[] = []
    const runHeldTasks = async () => {
      while (tasks.length > 0) await tasks.shift()!()
    }
    try {
      expect((await ask(registered)).status).toBe(201)
      await deliverQueuedMail(payload)
      expect(getMailSentTo(registered)).toHaveLength(1)
      mail.afterResponse = (task) => {
        tasks.push(task)
      }

      const answers = [await ask(fresh)]
      const freshTasks = tasks.length
      answers.push(await ask(registered))
      expect(answers.map(({ body, status }) => ({ body, status }))).toEqual([
        { body: { sent: true }, status: 201 },
        { body: { sent: true }, status: 201 },
      ])
      // Nothing is written or mailed for either until the held work runs,
      // and each answer leaves the same work behind.
      expect(await visitorsRegistrations(event, fresh)).toEqual([])
      expect(getMailSentTo(fresh)).toHaveLength(0)
      expect(getMailSentTo(registered)).toHaveLength(1)
      expect([freshTasks, tasks.length - freshTasks]).toEqual([1, 1])

      await runHeldTasks()
      expect(await visitorsRegistrations(event, fresh)).toHaveLength(1)
      expect(await visitorsRegistrations(event, registered)).toHaveLength(1)
      // Mailed by the held work itself: the new registration, and the
      // registered address's own sent again.
      expect(getMailSentTo(fresh)).toHaveLength(1)
      expect(getMailSentTo(registered)).toHaveLength(2)
    } finally {
      mail.afterResponse = previousAfter
      await runHeldTasks()
      mail.sink = previousSink
    }
  })

  it('mail a visitor placed after the answer with the work, when the app starts that work at once', async () => {
    const event = await createEvent({ capacity: 5 })
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-at-once-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    const previousAfter = mail.afterResponse
    mail.sink = sinkDir
    // Next's `after` once the answer is out: each task starts at once,
    // and one a task asks for starts while it is still running.
    const running: Promise<void>[] = []
    mail.afterResponse = (task) => {
      running.push(task())
    }
    const address = `at-once-${stamp}@example.test`
    try {
      const answer = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email: address, name: 'Al Once' },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(answer.body).toEqual({ sent: true })
      while (running.length > 0) await running.shift()
      expect(await visitorsRegistrations(event, address)).toHaveLength(1)
      // Sent by the work itself, not left for the scheduled run.
      const sent = readdirSync(sinkDir)
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter((message: { to: string }) => message.to === address)
      expect(sent).toHaveLength(1)
    } finally {
      mail.afterResponse = previousAfter
      while (running.length > 0) await running.shift()
      mail.sink = previousSink
    }
  })

  it('refuse a visitor before the answer where the event asks a waiver it no longer names', async () => {
    const event = await createEvent({ capacity: 5 })
    const document = await createWaiver()
    await payload.update({
      collection: 'events',
      data: { waiver: document, waiverRule: 'ask' } as never,
      id: event.id,
      overrideAccess: true,
    })
    // Its document deleted before anyone registered, so nothing is frozen.
    await payload.delete({
      collection: 'legal-documents',
      id: document,
      overrideAccess: true,
    })
    const address = `unnamed-waiver-${stamp}@example.test`
    const answer = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        guest: { email: address, name: 'Wren Waiver' },
        party: [],
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: null,
    })
    expect([answer.status, answer.refusal?.key]).toEqual([
      400,
      'reservation.refusals.notSetUp',
    ])
    expect(await visitorsRegistrations(event, address)).toEqual([])
  })

  it('refuse a visitor before the answer where the waiver the event asks has no published text', async () => {
    const event = await createEvent({ capacity: 5 })
    const document = await createWaiver('draft')
    await payload.update({
      collection: 'events',
      data: { waiver: document, waiverRule: 'ask' } as never,
      id: event.id,
      overrideAccess: true,
    })
    const address = `draft-waiver-${stamp}@example.test`
    const answer = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        guest: { email: address, name: 'Dana Draft' },
        party: [],
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: null,
    })
    expect([answer.status, answer.refusal?.key]).toEqual([
      400,
      'reservation.refusals.notSetUp',
    ])
    expect(await visitorsRegistrations(event, address)).toEqual([])
  })

  it('refuse a visitor, new or registered, when Stripe is gone from a paid event', async () => {
    const priced = (await payload.update({
      collection: 'events',
      id: (await createEvent({ capacity: 5 })).id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-person',
        },
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async () => ({
                  id: `cs_gone_${stamp}`,
                  url: 'https://checkout.test/gone',
                }),
              },
            },
          }) as never,
      },
    ]
    const registered = `gone-registered-${stamp}@example.test`
    const ask = (email: string) =>
      call(requestRegistrationEndpoint, {
        body: {
          eventId: priced.id,
          guest: { email, name: 'Gil Gone' },
          party: [],
          sessionIds: sessionIds(priced),
          waiverAccepted: true,
        },
        user: null,
      })
    try {
      expect((await ask(registered)).body).toEqual({ sent: true })
      options.processors = []
      const asked = [
        await ask(registered),
        await ask(`gone-new-${stamp}@example.test`),
      ]
      for (const answer of asked) {
        expect(answer.status).toBe(503)
        expect(answer.refusal?.key).toBe('reservation.refusals.notSetUp')
      }
      expect(
        await visitorsRegistrations(priced, `gone-new-${stamp}@example.test`),
      ).toHaveLength(0)
    } finally {
      options.processors = adapters
    }
  })

  it('open one payment page for two clicks on pay at once', async () => {
    const event = await createEvent({ capacity: 5 })
    const priced = (await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-person',
        },
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    const member = await createUser([])
    const registration = await register(member, priced)
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    let opened = 0
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async () => {
                  opened += 1
                  return {
                    id: `cs_twice_${stamp}_${opened}`,
                    url: `https://checkout.test/twice/${opened}`,
                  }
                },
                retrieve: async (id: string) => ({
                  amount_total: 1000,
                  id,
                  status: 'open',
                  url: `https://checkout.test/twice/${id.split('_').at(-1)}`,
                }),
              },
            },
            customers: { create: async () => ({ id: `cus_twice_${stamp}` }) },
          }) as never,
      },
    ]
    try {
      const pay = () =>
        call(registrationCheckoutEndpoint, {
          body: {},
          routeParams: { id: String(registration.id) },
          user: member,
        })
      const [first, second] = await Promise.all([pay(), pay()])
      expect(opened).toBe(1)
      expect(second.body).toEqual(first.body)
    } finally {
      options.processors = adapters
    }
  })

  it("open a visitor's payment by their ticket's link key, and to nobody without it", async () => {
    const event = await createEvent({ capacity: 5 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const asked: Record<string, unknown>[] = []
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async (params: Record<string, unknown>) => {
                  asked.push(params)
                  return {
                    id: `cs_visitor_${stamp}_${asked.length}`,
                    url: `https://checkout.test/visitor/${asked.length}`,
                  }
                },
                expire: async () => ({}),
                retrieve: async () => ({ status: 'expired' }),
              },
            },
          }) as never,
      },
    ]
    try {
      const address = `paying-visitor-${stamp}@example.test`
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: priced.id,
          guest: { email: address, name: 'Pat Payer' },
          party: [],
          sessionIds: sessionIds(priced),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(placed.status).toBe(201)
      // The page is made, and its way in is the ticket the mail carries.
      expect(placed.body).toEqual({ sent: true })
      const [visitorRegistration] = await visitorsRegistrations(priced, address)
      // Stripe's guest at the address: no customer, nothing to save a card
      // to, and back to the ticket the visitor's link opens.
      const [first] = asked
      expect(first).toMatchObject({ customer_email: address })
      expect(first).not.toHaveProperty('customer')
      expect(first).not.toHaveProperty('client_reference_id')
      expect(first).not.toHaveProperty('saved_payment_method_options')
      const code = computeTicketCode(payload.secret, visitorRegistration!.id)
      const key = computeTicketLinkKey(payload.secret, code)
      expect(first!.success_url).toContain(`${code}?k=${key}&checkout=paid`)

      // Later, from the ticket: the key opens the page, and nothing else does.
      const routeParams = { id: String(visitorRegistration!.id) }
      const withKey = await call(registrationCheckoutEndpoint, {
        body: { key, locale: 'en' },
        routeParams,
        user: null,
      })
      expect(withKey.status).toBe(200)
      expect(withKey.body.url).toBe('https://checkout.test/visitor/2')
      const wrongKey = await call(registrationCheckoutEndpoint, {
        body: { key: `${key.slice(1)}A` },
        routeParams,
        user: null,
      })
      expect(wrongKey.status).toBe(401)
      const someone = await call(registrationCheckoutEndpoint, {
        body: {},
        routeParams,
        user: await createUser([]),
      })
      expect(someone.status).toBe(400)

      // An account that claims the registration at its address leaves the
      // ticket's key paying it, now as the account; a stranger signed in
      // without the key is still refused.
      const claimer = await createUser([])
      await payload.db.updateOne({
        collection: 'users',
        data: { stripeCustomerId: `cus_claimer_${stamp}` },
        id: claimer.id,
      })
      await payload.db.updateOne({
        collection: 'registrations',
        data: { customer: claimer.id },
        id: visitorRegistration!.id,
      })
      const claimed = await call(registrationCheckoutEndpoint, {
        body: { key, locale: 'en' },
        routeParams,
        user: null,
      })
      expect(claimed).toMatchObject({
        body: { url: 'https://checkout.test/visitor/3' },
      })
      expect(asked[2]).toMatchObject({ customer: `cus_claimer_${stamp}` })
      const stranger = await call(registrationCheckoutEndpoint, {
        body: {},
        routeParams,
        user: await createUser([]),
      })
      expect(stranger.status).toBe(403)
    } finally {
      options.processors = adapters
    }
  })

  it('let staff, with a reason, confirm a waitlisted registration over capacity', async () => {
    const event = await createEvent({ capacity: 1 })
    const first = await createUser([])
    const second = await createUser([])
    await register(first, event)
    const waitlisted = await register(second, event)
    const routeParams = { id: String(waitlisted.id) }

    expect(
      (
        await call(approveRegistrationEndpoint, {
          body: { reason: 'Speaker' },
          routeParams,
          user: second,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await call(approveRegistrationEndpoint, {
          body: {},
          routeParams,
          user: admin,
        })
      ).status,
    ).toBe(400)

    const approved = await call(approveRegistrationEndpoint, {
      body: { reason: 'Speaker' },
      routeParams,
      user: admin,
    })
    expect(approved.status).toBe(200)
    expect(approved.body.status).toBe('confirmed')
    expect(approved.body.overrideReason).toBe('Speaker')
    // Who, when, and how full the session was, as data.
    const recorded = await payload.findByID({
      collection: 'registrations',
      id: waitlisted.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(recorded.override?.by).toBe(admin.id)
    expect(recorded.override?.at).toBeTruthy()
    expect(
      recorded.override?.seats?.map(({ capacity, held }) => ({
        capacity,
        held,
      })),
    ).toEqual((event.sessions ?? []).map(() => ({ capacity: 1, held: 1 })))
    expect(
      (
        await call(approveRegistrationEndpoint, {
          body: { reason: 'Again' },
          routeParams,
          user: admin,
        })
      ).status,
    ).toBe(409)

    // A cancelled registration is registered again, not approved back.
    await payload.update({
      collection: 'registrations',
      id: waitlisted.id,
      data: { status: 'cancelled' } as never,
      depth: 0,
      overrideAccess: true,
    })
    const refused = await call(approveRegistrationEndpoint, {
      body: { reason: 'Back' },
      routeParams,
      user: admin,
    })
    expect(refused.status).toBe(409)
    expect(refused.message).toMatch(/canceled/)
  })

  it('keeps a registration cancelled while staff approve it', async () => {
    const event = await createEvent({ capacity: 1 })
    await register(await createUser([]), event)
    const waitlisted = await register(await createUser([]), event)
    // The guest cancels just after the approval has read the registration.
    let cancelled = false
    const read = payload.findByID.bind(payload)
    const spy = vi.spyOn(payload, 'findByID').mockImplementation((async (
      args: Parameters<typeof read>[0],
    ) => {
      const found = await read(args)
      if (
        !cancelled &&
        args.collection === 'registrations' &&
        String(args.id) === String(waitlisted.id)
      ) {
        cancelled = true
        await payload.update({
          collection: 'registrations',
          data: { status: 'cancelled' } as never,
          depth: 0,
          id: waitlisted.id,
          overrideAccess: true,
        })
      }
      return found
    }) as never)
    let approved: Awaited<ReturnType<typeof call>>
    try {
      approved = await call(approveRegistrationEndpoint, {
        body: { reason: 'Speaker' },
        routeParams: { id: String(waitlisted.id) },
        user: admin,
      })
    } finally {
      spy.mockRestore()
    }
    expect(cancelled).toBe(true)
    expect((await storedRegistration(waitlisted.id)).status).toBe('cancelled')
    expect(approved.status).toBe(409)
    expect(approved.message).toMatch(/is canceled/)
  })

  it('takes the event before the registration when staff save a cancellation during an approval', async () => {
    const event = await createEvent({ capacity: 1 })
    await register(await createUser([]), event)
    const waitlisted = await register(await createUser([]), event)
    const staff = await createUser(['reservation:bookings'])
    const opened = (await storedRegistration(waitlisted.id)).updatedAt
    /** Whether some statement waits on a lock another transaction holds. */
    const waiting = async () => {
      const { rows } = (await payload.db.drizzle.execute(
        'select count(*)::int as n from pg_locks where not granted',
      )) as unknown as { rows: { n: number }[] }
      return (rows[0]?.n ?? 0) > 0
    }
    // Once the approval holds the event, staff save the form they opened
    // before it, cancelling.
    let saving: Promise<unknown> | undefined
    let reads = 0
    const read = payload.findByID.bind(payload)
    const spy = vi.spyOn(payload, 'findByID').mockImplementation((async (
      args: Parameters<typeof read>[0],
    ) => {
      const found = await read(args)
      if (
        args.collection === 'registrations' &&
        String(args.id) === String(waitlisted.id) &&
        args.req?.user?.id === admin.id &&
        (reads += 1) === 2
      ) {
        saving = payload.update({
          collection: 'registrations',
          data: { status: 'cancelled', updatedAt: opened } as never,
          depth: 0,
          id: waitlisted.id,
          overrideAccess: false,
          user: staff as never,
        })
        saving.catch(() => undefined)
        for (let i = 0; i < 50 && !(await waiting()); i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
      }
      return found
    }) as never)
    let approved: Awaited<ReturnType<typeof call>>
    try {
      approved = await call(approveRegistrationEndpoint, {
        body: { reason: 'Speaker' },
        routeParams: { id: String(waitlisted.id) },
        user: admin,
      })
    } finally {
      spy.mockRestore()
    }
    expect(saving).toBeDefined()
    // A database error is told by its cause: "deadlock detected".
    const saved = await saving!.then(
      () => null,
      (error: Error) =>
        (error.cause as Error | undefined)?.message ?? error.message,
    )
    expect(approved.message).toBeUndefined()
    expect(approved.status).toBe(200)
    // The save waited for the approval, then found its form out of date.
    expect(saved).toMatch(/changed since you opened it/)
    expect((await storedRegistration(waitlisted.id)).status).toBe('confirmed')
  })

  it('keeps a registration cancelled while staff change it', async () => {
    const event = await createEvent({ capacity: 5 })
    const held = await register(await createUser([]), event)
    expect(held.status).toBe('confirmed')
    // The guest cancels just after the change has read the registration.
    let cancelled = false
    const read = payload.findByID.bind(payload)
    const spy = vi.spyOn(payload, 'findByID').mockImplementation((async (
      args: Parameters<typeof read>[0],
    ) => {
      const found = await read(args)
      if (
        !cancelled &&
        args.collection === 'registrations' &&
        String(args.id) === String(held.id)
      ) {
        cancelled = true
        await payload.update({
          collection: 'registrations',
          data: { status: 'cancelled' } as never,
          depth: 0,
          id: held.id,
          overrideAccess: true,
        })
      }
      return found
    }) as never)
    let changed: Awaited<ReturnType<typeof call>>
    try {
      changed = await call(changeRegistrationEndpoint, {
        body: { party: party(1), reason: 'Family' },
        routeParams: { id: String(held.id) },
        user: admin,
      })
    } finally {
      spy.mockRestore()
    }
    expect(cancelled).toBe(true)
    expect((await storedRegistration(held.id)).status).toBe('cancelled')
    expect(changed.status).toBe(409)
    expect(changed.refusal?.key).toBe(
      'reservation.refusals.registrationCancelled',
    )
  })
})

describe('an event coordinator', () => {
  it('confirms past capacity, approves and vouches at the events of the locations their grant names, and nowhere else', async () => {
    const place = (name: string) =>
      payload.create({
        collection: 'locations',
        data: { name, slug: `${name}-${stamp}` } as never,
        overrideAccess: true,
      })
    const here = await place('coordinated')
    const there = await place('elsewhere')
    const coordinator = await createUser(['reservation:event-coordinator'], {
      at: [here.id],
    })
    const unnamed = await createUser(['reservation:event-coordinator'], {
      at: [there.id],
    })
    const stayCoordinator = await createUser(['reservation:stay-coordinator'], {
      at: [here.id],
    })
    const eventHere = await createEvent({ capacity: 1, location: here.id })
    const eventThere = await createEvent({ capacity: 1, location: there.id })
    for (const event of [eventHere, eventThere]) {
      await register(await createUser([]), event)
    }
    const waitingHere = await register(await createUser([]), eventHere)
    const alsoHere = await register(await createUser([]), eventHere)
    const waitingThere = await register(await createUser([]), eventThere)
    expect(waitingHere.status).toBe('waitlisted')
    expect(waitingThere.status).toBe('waitlisted')
    const approve = (user: User, id: number | string) =>
      call(approveRegistrationEndpoint, {
        body: { reason: 'Speaker' },
        routeParams: { id: String(id) },
        user,
      })

    // Only where the location names them, and only the events' list.
    expect((await approve(coordinator, waitingThere.id)).status).toBe(403)
    expect((await approve(unnamed, alsoHere.id)).status).toBe(403)
    expect((await approve(stayCoordinator, alsoHere.id)).status).toBe(403)
    const approved = await approve(coordinator, waitingHere.id)
    expect(approved.status).toBe(200)
    expect(approved.body.status).toBe('confirmed')
    expect((await storedRegistration(waitingHere.id)).override?.by).toBe(
      coordinator.id,
    )
    // A vouch is refused the same way; here it reaches the registration,
    // which waits on no one's word.
    const vouch = (user: User, id: number | string) =>
      call(vouchRegistrationEndpoint, {
        body: { reason: 'Paying by check' },
        routeParams: { id: String(id) },
        user,
      })
    expect((await vouch(coordinator, waitingThere.id)).status).toBe(403)
    expect((await vouch(stayCoordinator, alsoHere.id)).status).toBe(403)
    expect((await vouch(coordinator, alsoHere.id)).status).toBe(409)

    // They read their locations' registrations, and no one else's.
    const as = (user: User) =>
      createPayloadRequest({ payload, user: user as never })
    const seen = await payload.find({
      collection: 'registrations',
      depth: 0,
      limit: 0,
      overrideAccess: false,
      req: await as(coordinator),
      where: { event: { in: [eventHere.id, eventThere.id] } },
    })
    expect(seen.docs.map((registration) => getId(registration.event))).toEqual(
      seen.docs.map(() => eventHere.id),
    )
    expect(seen.totalDocs).toBe(3)

    // They work the desk of their locations' events, may seat past
    // capacity there, and are named to it as someone who can.
    const desks = (await getCheckInEvents(await as(coordinator))).map(
      (event) => event.id,
    )
    expect(desks).toContain(String(eventHere.id))
    expect(desks).not.toContain(String(eventThere.id))
    const onDesk = await getCheckInAnswer(await as(coordinator), alsoHere.id)
    expect(onDesk.mayOverrideCapacity).toBe(true)
    expect(onDesk.confirmers.map((person) => person.email)).toContain(
      coordinator.email,
    )
    expect(
      (await getCheckInAnswer(await as(admin), waitingThere.id)).confirmers.map(
        (person) => person.email,
      ),
    ).not.toContain(coordinator.email)
  })
})

describe('what an endpoint answers with', () => {
  // Every endpoint here writes past access. Its answer is the registration
  // as its caller may read it through the collection, or, for the desk,
  // which reads none that way, the desk's own view: never the write's own
  // result, which at depth 1 carries the member's whole account and every
  // staff member's who touched the registration.
  it('names no account to the desk, the member or whoever looks after bookings, and no field closed to the caller', async () => {
    const desk = await createUser(['reservation:check-in'])
    const bookings = await createUser(['reservation:bookings'])
    const member = await createUser([])
    // A closure link out: the bearer token a populated account carried.
    const token = `closure-${member.id}`
    await payload.update({
      collection: 'users',
      id: member.id,
      data: {
        deletionRequestedAt: new Date().toISOString(),
        deletionTokenHash: token,
        deletionTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      } as never,
      overrideAccess: true,
    })
    const event = await createEvent({ capacity: 5 })
    const [day] = sessionIds(event)

    const requested = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        party: [],
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: member,
    })
    expect(requested.status).toBe(201)
    expectNoAccount(requested.body)
    const routeParams = { id: String(requested.body.id) }

    const ticked = await call(checkInEndpoint, {
      body: { attendees: [REGISTRANT], session: day },
      routeParams,
      user: desk,
    })
    expect(ticked.status).toBe(200)
    expectNoAccount(ticked.body)
    expect(JSON.stringify(ticked.body)).not.toContain(token)

    // A reason recorded by whoever looks after bookings: the stamp beside
    // it is closed to the registration's owner.
    await payload.update({
      collection: 'registrations',
      id: requested.body.id,
      data: { overrideReason: 'Volunteer' } as never,
      overrideAccess: true,
      user: bookings as never,
    })
    expect((await storedRegistration(requested.body.id)).override?.by).toBe(
      bookings.id,
    )

    // The owner grows the party: their registration as they may read it,
    // the desk's tick by id, and not the stamp closed to them.
    const grown = await call(changeRegistrationEndpoint, {
      body: { party: [{ ageGroup: 'adult', name: 'Plus one' }] },
      routeParams,
      user: member,
    })
    expect(grown.status).toBe(200)
    expectNoAccount(grown.body)
    expect(grown.body.guestCount).toBe(2)
    expect(grown.body.checkIns[0].by).toBe(desk.id)
    expect(grown.body.override).toBeUndefined()

    // The desk adds a name through the same endpoint: the desk's view.
    const added = await call(changeRegistrationEndpoint, {
      body: {
        party: [
          { ageGroup: 'adult', name: 'Plus one' },
          { ageGroup: 'adult', name: 'Late comer' },
        ],
      },
      routeParams,
      user: desk,
    })
    expect(added.status).toBe(200)
    expectNoAccount(added.body)
    expect(added.body.attendees).toHaveLength(3)

    // Whoever looks after bookings reads the stamp, by id.
    const full = await createEvent({ capacity: 1 })
    await register(await createUser([]), full)
    const waiting = await register(await createUser([]), full)
    const approved = await call(approveRegistrationEndpoint, {
      body: { reason: 'Speaker' },
      routeParams: { id: String(waiting.id) },
      user: bookings,
    })
    expect(approved.status).toBe(200)
    expectNoAccount(approved.body)
    expect(approved.body.override.by).toBe(bookings.id)

    // A registration cancelled and taken again keeps its rows, and the
    // member is answered with none of the accounts behind them.
    await payload.update({
      collection: 'registrations',
      id: requested.body.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: true,
      user: bookings as never,
    })
    const again = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        party: [],
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: member,
    })
    expect(again.status).toBe(201)
    expect(again.body.id).toBe(requested.body.id)
    expectNoAccount(again.body)

    // And a read past access no longer carries the token at all: it is
    // hidden, as Payload hides its own.
    const populated = await payload.findByID({
      collection: 'registrations',
      id: requested.body.id,
      depth: 1,
      overrideAccess: true,
    })
    expect(populated.customer).toMatchObject({ id: member.id })
    expect(populated.customer).not.toHaveProperty('deletionTokenHash')
  })
})

describe('lodging', () => {
  let stayTypeId: number | string
  let roomId: number | string

  beforeAll(async () => {
    const stayType = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Bunk ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    stayTypeId = stayType.id
    const room = await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: locationId,
        name: `Dorm ${stamp}`,
        quantity: 1,
        services: [stayTypeId],
      } as never,
      overrideAccess: true,
    })
    roomId = room.id
  })

  it('answers a stay request with the stay as the member may read it, its departure as asked', async () => {
    const member = await createUser([])
    const start = new Date(Date.now() + 2400 * 3_600_000)
    const departure = new Date(start.getTime() + 2 * 86_400_000).toISOString()
    const answer = await call(requestReservationEndpoint, {
      body: {
        endTime: departure,
        locationId,
        party: [],
        startTime: start.toISOString(),
        waiverAccepted: true,
      },
      user: member,
    })
    expect(answer.status).toBe(201)
    expectNoAccount(answer.body)
    expect(answer.body.customer).toBe(member.id)
    // Two nights stay two nights: every stay type keeps the guest's dates.
    expect(answer.body.endTime).toBe(departure)

    const tooLong = await call(requestReservationEndpoint, {
      body: {
        endTime: new Date(start.getTime() + 31 * 86_400_000).toISOString(),
        locationId,
        party: [],
        startTime: start.toISOString(),
        waiverAccepted: true,
      },
      user: member,
    })
    expect(tooLong).toMatchObject({
      message: 'A stay can be booked for up to 30 nights.',
      status: 400,
    })
  })

  it('takes a stay request from a visitor as the guest they name, and one paid online only from an account', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-stay-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    const address = `staying-visitor-${stamp}@example.test`
    const start = new Date(Date.now() + 2450 * 3_600_000)
    const ask = (locationOf: number | string) =>
      call(requestReservationEndpoint, {
        body: {
          endTime: new Date(start.getTime() + 2 * 86_400_000).toISOString(),
          guest: { email: address, name: 'Sol Stayer' },
          locale: 'es',
          locationId: locationOf,
          party: [],
          startTime: start.toISOString(),
          waiverAccepted: true,
        },
        user: null,
      })
    try {
      const answer = await ask(locationId)
      expect(answer.status).toBe(201)
      const stay = await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id: answer.body.id,
        overrideAccess: true,
      })
      expect(stay).toMatchObject({
        guest: { email: address, locale: 'es', name: 'Sol Stayer' },
        status: 'pending',
      })
      expect(stay.customer ?? null).toBeNull()
      // Told in their language, and pointed at no account page.
      const [received] = await mailTo(sinkDir, address)
      expect(received?.text).not.toMatch(/account\/reservations/)

      // The mail opens the stay by its link: its key
      // reads and cancels it; the id alone, or another key, finds nothing.
      const link = /\/es\/stays\/([^?\s]+)\?key=([\w-]+)/.exec(
        received?.text ?? '',
      )
      expect(link?.[1]).toBe(String(stay.id))
      const byLink = (
        endpoint: typeof viewVisitorStayEndpoint,
        id: number | string,
        key?: string,
      ) =>
        call(endpoint as never, {
          body: null,
          query: key ? { key } : {},
          routeParams: { id: String(id) },
          user: null,
        })
      const key = link![2]!
      expect((await byLink(viewVisitorStayEndpoint, stay.id)).status).toBe(404)
      expect(
        (await byLink(viewVisitorStayEndpoint, stay.id, `${key}A`)).status,
      ).toBe(404)
      const shown = await byLink(viewVisitorStayEndpoint, stay.id, key)
      expect(shown.body).toMatchObject({ guestCount: 1, status: 'pending' })
      // A key mailed before the secret was rotated still opens it.
      const before = computeStayLinkKey('the-secret-before', stay.id)
      expect(
        (await byLink(viewVisitorStayEndpoint, stay.id, before)).status,
      ).toBe(404)
      expect(
        await withPreviousSecret(
          'the-secret-before',
          async () =>
            (await byLink(viewVisitorStayEndpoint, stay.id, before)).status,
        ),
      ).toBe(200)
      // The guest's own details stay out of what the link shows.
      expect(shown.body.guest).toBeUndefined()
      // An account that claims the stay at its address leaves the key
      // opening it: the key proves the mail was received.
      await payload.db.updateOne({
        collection: 'reservations',
        data: { customer: (await createUser([])).id },
        id: stay.id,
      })
      expect((await byLink(viewVisitorStayEndpoint, stay.id, key)).status).toBe(
        200,
      )
      const cancelled = await byLink(cancelVisitorStayEndpoint, stay.id, key)
      expect(cancelled).toMatchObject({ body: { status: 'cancelled' } })
      // The write after a claim drops the guest the account replaced.
      const after = await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id: stay.id,
        overrideAccess: true,
      })
      expect(after.guest?.email ?? null).toBeNull()

      // A stay already begun is past the window for the link as for a
      // member, where a job's cancel is not.
      const late = await ask(locationId)
      expect(late.status).toBe(201)
      await payload.db.updateOne({
        collection: 'reservations',
        data: { startTime: new Date(Date.now() - 3_600_000).toISOString() },
        id: late.body.id,
      })
      const lateKey = (await mailTo(sinkDir, address))
        .map(
          (sent) =>
            new RegExp(
              `/es/stays/${String(late.body.id)}\\?key=([\\w-]+)`,
            ).exec(sent.text)?.[1],
        )
        .find(Boolean)
      expect(lateKey).toBeTruthy()
      const refused = await byLink(
        cancelVisitorStayEndpoint,
        late.body.id,
        lateKey,
      )
      expect(refused.refusal?.key).toBe('reservation.refusals.tooLateToCancel')
      // Moved to now, it would hold the room the suites after it book.
      await payload.db.updateOne({
        collection: 'reservations',
        data: { status: 'cancelled' },
        id: late.body.id,
      })
    } finally {
      mail.sink = previousSink
    }

    const paidNow = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Paid now ${stamp}`,
        pricing: {
          amount: 5000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-party-per-night',
        },
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    const online = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Paid-online house ${stamp}`,
        slug: `paid-online-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: online.id,
        name: `Paid room ${stamp}`,
        quantity: 1,
        services: [paidNow.id],
      } as never,
      overrideAccess: true,
    })
    const refused = await ask(online.id)
    expect(refused.status).toBe(400)
    expect(refused.refusal?.key).toBe('reservation.refusals.signInToPayOnline')
  })

  it('quotes a guest who stays without charge nothing, for the whole party, and marks the stay so', async () => {
    const priced = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Priced ${stamp}`,
        pricing: {
          amount: 5000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'on-arrival',
          unit: 'per-person-per-night',
        },
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    try {
      const volunteer = await createUser(['reservation:free-stay'])
      const member = await createUser([])
      const priceFor = async (user: User) =>
        (
          await call(stayPricingEndpoint as never, {
            body: null,
            query: { stayType: String(priced.id) },
            user,
          })
        ).body?.pricing
      expect(await priceFor(member)).toMatchObject({ amount: 5000 })
      expect(await priceFor(volunteer)).toBeNull()

      const start = new Date(Date.now() + 2600 * 3_600_000)
      const answer = await call(requestReservationEndpoint, {
        body: {
          endTime: new Date(start.getTime() + 3 * 86_400_000).toISOString(),
          locationId,
          party: [{ ageGroup: 'adult', gender: 'female', name: 'Companion' }],
          startTime: start.toISOString(),
          waiverAccepted: true,
        },
        user: volunteer,
      })
      expect(answer.status).toBe(201)
      expect(answer.body).toMatchObject({
        freeStay: true,
        payment: { amountAgreed: 0, status: 'none' },
        status: 'pending',
      })
    } finally {
      await payload.update({
        collection: 'stay-types',
        data: { active: false } as never,
        id: priced.id,
        overrideAccess: true,
      })
    }
  })

  it("lists the houses that take stays, quotes the chosen house's price, and follows the type its coordinator settles", async () => {
    const member = await createUser([])
    const typeAt = (name: string, amount: number) =>
      payload.create({
        collection: 'stay-types',
        data: {
          active: true,
          duration: 60,
          name: `${name} ${stamp}`,
          pricing: {
            amount,
            currency: 'usd',
            mode: 'fixed',
            settlement: 'on-arrival',
            unit: 'per-party-per-night',
          },
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })
    const guestRoom = await typeAt('Guest room', 5000)
    const suite = await typeAt('Suite', 8000)
    const house = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Two-type house ${stamp}`,
        slug: `two-type-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const roomless = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Roomless ${stamp}`,
        slug: `roomless-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    for (const type of [guestRoom, suite]) {
      await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: house.id,
          name: `${type.name} room`,
          quantity: 1,
          services: [type.id],
        } as never,
        overrideAccess: true,
      })
    }
    try {
      const listed = (
        await call(stayHousesEndpoint as never, { body: null, user: member })
      ).body as {
        docs: {
          id: number | string
          stayTypes: { name: string; pricing: { amount?: number } | null }[]
        }[]
      }
      const getHouse = (id: number | string) =>
        listed.docs.find((row) => String(row.id) === String(id))
      // A house with no room is not offered.
      expect(getHouse(roomless.id)).toBeUndefined()
      // Each names the zone a stay's dates there are on.
      expect(
        (getHouse(house.id) as undefined | { timezone?: string })?.timezone,
      ).toBe(
        (
          await payload.findByID({
            collection: 'locations',
            id: house.id,
            overrideAccess: true,
          })
        ).timezone,
      )
      expect(getHouse(locationId)?.stayTypes.map((type) => type.name)).toEqual([
        `Bunk ${stamp}`,
      ])
      // Each type names its waiver's page, for the form to link.
      const { slug: waiverSlug } = await payload.findByID({
        collection: 'legal-documents',
        id: waiverId,
        depth: 0,
        overrideAccess: true,
      })
      expect(getHouse(house.id)?.stayTypes).toMatchObject([
        { name: `Guest room ${stamp}`, pricing: { amount: 5000 }, waiverSlug },
        { name: `Suite ${stamp}`, pricing: { amount: 8000 }, waiverSlug },
      ])

      // The request takes the first by name, at its price for the nights.
      const start = new Date(Date.now() + 2800 * 3_600_000)
      const answer = await call(requestReservationEndpoint, {
        body: {
          endTime: new Date(start.getTime() + 2 * 86_400_000).toISOString(),
          locationId: house.id,
          party: [],
          startTime: start.toISOString(),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(answer.status).toBe(201)
      const id = answer.body.id as number | string
      const requested = await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id,
        overrideAccess: true,
      })
      expect(String(requested.service)).toBe(String(guestRoom.id))
      expect(requested.payment?.amountAgreed).toBe(10000)

      // Its coordinator settles the suite, and the price follows.
      const settled = await payload.update({
        collection: 'reservations',
        data: { service: suite.id } as never,
        id,
        overrideAccess: true,
      })
      expect(settled.payment?.amountAgreed).toBe(16000)
    } finally {
      for (const type of [guestRoom, suite]) {
        await payload.update({
          collection: 'stay-types',
          data: { active: false } as never,
          id: type.id,
          overrideAccess: true,
        })
      }
    }
  })

  it("prices a stay by the nights on the house's clock, not by its hours", async () => {
    const member = await createUser([])
    const nightly = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Nightly ${stamp}`,
        pricing: {
          amount: 5000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'on-arrival',
          unit: 'per-party-per-night',
        },
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    const house = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Chicago house ${stamp}`,
        slug: `chicago-house-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: house.id,
        name: `Nightly room ${stamp}`,
        quantity: 1,
        services: [nightly.id],
      } as never,
      overrideAccess: true,
    })
    try {
      // 22:00 on one day to 08:00 two days on, in Chicago: 34 hours, and
      // one day apart in UTC, but two nights at the house.
      const day = getDayInZone(
        new Date(Date.now() + 2900 * 3_600_000),
        'America/Chicago',
      )
      const startTime = getInstantInZone(day, '22:00', 'America/Chicago')
      const endTime = getInstantInZone(
        getDayInZone(
          new Date(startTime.getTime() + 2 * 86_400_000),
          'America/Chicago',
        ),
        '08:00',
        'America/Chicago',
      )
      const answer = await call(requestReservationEndpoint, {
        body: {
          endTime: endTime.toISOString(),
          locationId: house.id,
          party: [],
          startTime: startTime.toISOString(),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(answer.status).toBe(201)
      expect(answer.body).toMatchObject({
        payment: { amountAgreed: 10000 },
      })
    } finally {
      await payload.update({
        collection: 'stay-types',
        data: { active: false } as never,
        id: nightly.id,
        overrideAccess: true,
      })
    }
  })

  it('quotes a stay at a house of several types at the least its type allows, never at nothing', async () => {
    const member = await createUser([])
    const typeAt = (name: string, pricing: Record<string, unknown>) =>
      payload.create({
        collection: 'stay-types',
        data: {
          active: true,
          duration: 60,
          name: `${name} ${stamp}`,
          pricing: {
            currency: 'usd',
            settlement: 'on-arrival',
            unit: 'per-party-per-night',
            ...pricing,
          },
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })
    // First by name: the type a request takes.
    const cabin = await typeAt('A cabin', {
      maximum: 9000,
      minimum: 3000,
      mode: 'sliding',
    })
    const tent = await typeAt('B tent', { amount: 1000, mode: 'fixed' })
    const house = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Scale house ${stamp}`,
        slug: `scale-house-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    for (const type of [cabin, tent]) {
      await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: house.id,
          name: `${type.name} room`,
          quantity: 1,
          services: [type.id],
        } as never,
        overrideAccess: true,
      })
    }
    try {
      const start = new Date(Date.now() + 2900 * 3_600_000)
      const answer = await call(requestReservationEndpoint, {
        body: {
          endTime: new Date(start.getTime() + 2 * 86_400_000).toISOString(),
          locationId: house.id,
          party: [],
          startTime: start.toISOString(),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(answer.status).toBe(201)
      const stored = await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id: answer.body.id,
        overrideAccess: true,
      })
      expect(String(stored.service)).toBe(String(cabin.id))
      // Two nights at the scale's least.
      expect(stored.payment?.amountAgreed).toBe(6000)
    } finally {
      for (const type of [cabin, tent]) {
        await payload.update({
          collection: 'stay-types',
          data: { active: false } as never,
          id: type.id,
          overrideAccess: true,
        })
      }
    }
  })

  it("takes a member's request for nights in a room that has a schedule", async () => {
    const member = await createUser([])
    const house = await payload.create({
      collection: 'locations',
      data: {
        name: `Hours house ${stamp}`,
        slug: `hours-house-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const room = await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: house.id,
        name: `Hours room ${stamp}`,
        quantity: 1,
        services: [stayTypeId],
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'schedules',
      data: {
        name: `Office hours ${stamp}`,
        recurringSlots: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(
          (day) => ({ day, endTime: '17:00', startTime: '09:00' }),
        ),
        resource: room.id,
        scheduleType: 'recurring',
      } as never,
      overrideAccess: true,
    })
    const start = new Date(Date.now() + 3600 * 3_600_000)
    start.setUTCHours(10, 0, 0, 0)
    const answer = await call(requestReservationEndpoint, {
      body: {
        endTime: new Date(start.getTime() + 3 * 86_400_000).toISOString(),
        locationId: house.id,
        party: [],
        startTime: start.toISOString(),
        waiverAccepted: true,
      },
      user: member,
    })
    expect(answer.status).toBe(201)
    expect(
      (payload.config.admin.custom as { reservationTimezone?: string })
        ?.reservationTimezone,
    ).toBe(payload.config.admin.timezones?.defaultTimezone)
  })

  it('quotes a confirmed stay its guest changes again, and tells staff and the guest', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-stay-changed-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const member = await createUser([])
      const req = await createPayloadRequest({ user: member as never, payload })
      const snapshot = await freezeWaiver(req, waiverId)
      const nightly = await payload.create({
        collection: 'stay-types',
        data: {
          active: true,
          duration: 60,
          name: `Nightly ${stamp}`,
          pricing: {
            amount: 4000,
            currency: 'usd',
            mode: 'fixed',
            settlement: 'on-arrival',
            unit: 'per-party-per-night',
          },
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })
      const house = await payload.create({
        collection: 'locations',
        data: {
          name: `Lake house ${stamp}`,
          slug: `lake-house-${stamp}`,
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: house.id,
          name: `Lake room ${stamp}`,
          quantity: 1,
          services: [nightly.id],
        } as never,
        overrideAccess: true,
      })
      const start = new Date(Date.now() + 3800 * HOUR)
      const night = (n: number) =>
        new Date(start.getTime() + n * 24 * HOUR).toISOString()
      const placed = await placeStay({
        data: {
          customer: member.id,
          party: [],
          payment: { amountAgreed: 8000, currency: 'usd' },
          purpose: 'family-visit',
          waiverAccepted: true,
        },
        endTime: night(2),
        locationId: house.id,
        req,
        startTime: night(0),
        stayTypeId: nightly.id,
        waiverSnapshotId: snapshot.id,
      })
      await payload.update({
        collection: 'reservations',
        data: { status: 'confirmed' } as never,
        id: placed.id,
        overrideAccess: true,
        user: admin as never,
      })
      await deliverQueuedMail(payload)
      const sent = readdirSync(sinkDir).length

      // The guest stays two nights more.
      const changed = await payload.update({
        collection: 'reservations',
        data: { endTime: night(4) } as never,
        id: placed.id,
        overrideAccess: false,
        user: member as never,
      })
      expect(changed.status).toBe('confirmed')
      expect(changed.payment?.amountAgreed).toBe(16000)
      await deliverQueuedMail(payload)
      const after = readdirSync(sinkDir)
        .sort()
        .slice(sent)
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
      const toGuest = after.filter((m: { to: string }) => m.to === member.email)
      expect(toGuest.map((m: { subject: string }) => m.subject)).toEqual([
        `Your stay at Lake house ${stamp} has changed`,
      ])
      const toStaff = after.filter((m: { subject: string }) =>
        m.subject.startsWith('Stay changed'),
      )
      expect(toStaff.length).toBeGreaterThan(0)
      expect(toStaff[0].text).toContain('(was')
    } finally {
      mail.sink = previousSink
      // Inactive again, so no other request takes it as its house's type.
      await payload.update({
        collection: 'stay-types',
        data: { active: false } as never,
        overrideAccess: true,
        where: { name: { equals: `Nightly ${stamp}` } },
      })
    }
  })

  it('keeps an account, a room and a stay type while a stay still needs them', async () => {
    const member = await createUser([])
    const req = await createPayloadRequest({ user: member as never, payload })
    const snapshot = await freezeWaiver(req, waiverId)
    const start = new Date(Date.now() + 3900 * HOUR)
    const stay = await placeStay({
      data: {
        customer: member.id,
        party: [],
        payment: { amountAgreed: 0, currency: 'usd' },
        purpose: 'family-visit',
        waiverAccepted: true,
      },
      endTime: new Date(start.getTime() + 24 * HOUR).toISOString(),
      locationId,
      req,
      startTime: start.toISOString(),
      stayTypeId,
      waiverSnapshotId: snapshot.id,
    })
    await expect(
      payload.delete({
        collection: 'users',
        id: member.id,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/stays \(1\)/),
      status: 409,
    })
    await expect(
      payload.delete({
        collection: 'stay-rooms',
        id: roomId,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'stay-types',
        id: stayTypeId,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    await payload.update({
      collection: 'reservations',
      data: { status: 'cancelled' } as never,
      id: stay.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      id: member.id,
      overrideAccess: true,
    })
  })

  it('moves the stays of a room moved to another location with it', async () => {
    const member = await createUser([])
    const req = await createPayloadRequest({ user: member as never, payload })
    const snapshot = await freezeWaiver(req, waiverId)
    const [north, south] = await Promise.all(
      ['North', 'South'].map((name) =>
        payload.create({
          collection: 'locations',
          data: {
            name: `${name} house ${stamp}`,
            slug: `${name.toLowerCase()}-house-${stamp}`,
          } as never,
          overrideAccess: true,
        }),
      ),
    )
    const room = await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: north!.id,
        name: `Moving room ${stamp}`,
        quantity: 1,
        services: [stayTypeId],
      } as never,
      overrideAccess: true,
    })
    const start = new Date(Date.now() + 4000 * HOUR)
    const stay = await placeStay({
      data: {
        customer: member.id,
        party: [],
        payment: { amountAgreed: 0, currency: 'usd' },
        purpose: 'family-visit',
        waiverAccepted: true,
      },
      endTime: new Date(start.getTime() + 24 * HOUR).toISOString(),
      locationId: north!.id,
      req,
      startTime: start.toISOString(),
      stayTypeId,
      waiverSnapshotId: snapshot.id,
    })
    expect(getId(stay.location)).toBe(north!.id)
    await payload.update({
      collection: 'stay-rooms',
      data: { location: south!.id } as never,
      id: room.id,
      overrideAccess: true,
    })
    const moved = await payload.findByID({
      collection: 'reservations',
      depth: 0,
      id: stay.id,
      overrideAccess: true,
    })
    expect(getId(moved.location)).toBe(south!.id)
  })

  it('lets a stay lapse as it stands under its lock, never over a confirmation made meanwhile', async () => {
    const deadlines = getReservationOptions(payload).deadlines
    deadlines.pendingStayHours = 72
    const member = await createUser([])
    const req = await createPayloadRequest({ user: member as never, payload })
    const start = new Date(Date.now() + 4300 * HOUR)
    const stay = await placeStay({
      data: {
        customer: member.id,
        party: [],
        payment: { amountAgreed: 0, currency: 'usd' },
        purpose: 'family-visit',
        waiverAccepted: true,
      },
      endTime: new Date(start.getTime() + 24 * HOUR).toISOString(),
      locationId,
      req,
      startTime: start.toISOString(),
      stayTypeId,
      waiverSnapshotId: (await freezeWaiver(req, waiverId)).id,
    }).finally(() => {
      deadlines.pendingStayHours = null
    })
    const {
      docs: [job],
    } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: 'reservationCancelLapsedStay' } },
          { 'input.id': { equals: String(stay.id) } },
        ],
      },
    })
    await payload.update({
      collection: 'payload-jobs',
      data: { waitUntil: new Date(Date.now() - 1000).toISOString() },
      id: job!.id,
      overrideAccess: true,
    })
    // A coordinator confirms the stay just after the job has read it.
    let confirming: Promise<unknown> | undefined
    let raced = false
    const read = payload.findByID.bind(payload)
    const spy = vi.spyOn(payload, 'findByID').mockImplementation((async (
      args: Parameters<typeof read>[0],
    ) => {
      const found = await read(args)
      if (
        !confirming &&
        args.collection === 'reservations' &&
        String(args.id) === String(stay.id)
      ) {
        confirming = payload.update({
          collection: 'reservations',
          data: { status: 'confirmed' } as never,
          id: stay.id,
          overrideAccess: true,
          user: admin as never,
        })
        raced = await settlesWithin(confirming, 1500)
      }
      return found
    }) as never)
    try {
      await payload.jobs.runByID({ id: job!.id, overrideAccess: true })
    } finally {
      spy.mockRestore()
    }
    await confirming?.catch(() => undefined)
    const final = (
      await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id: stay.id,
        overrideAccess: true,
      })
    ).status
    // The confirmation either waited for the lapse, or the lapse saw it.
    expect(raced && final === 'cancelled').toBe(false)
    if (final !== 'cancelled') {
      await payload.update({
        collection: 'reservations',
        data: { status: 'cancelled' } as never,
        id: stay.id,
        overrideAccess: true,
      })
    }
  })

  it('lets a stay request nobody confirmed lapse, where the app sets the hours', async () => {
    const deadlines = getReservationOptions(payload).deadlines
    deadlines.pendingStayHours = 72
    try {
      const member = await createUser([])
      const req = await createPayloadRequest({ user: member as never, payload })
      const snapshot = await freezeWaiver(req, waiverId)
      const start = new Date(Date.now() + 4100 * HOUR)
      const ask = (offset: number) =>
        placeStay({
          data: {
            customer: member.id,
            party: [],
            payment: { amountAgreed: 0, currency: 'usd' },
            purpose: 'family-visit',
            waiverAccepted: true,
          },
          endTime: new Date(
            start.getTime() + (offset + 1) * 24 * HOUR,
          ).toISOString(),
          locationId,
          req,
          startTime: new Date(
            start.getTime() + offset * 24 * HOUR,
          ).toISOString(),
          stayTypeId,
          waiverSnapshotId: snapshot.id,
        })
      const unanswered = await ask(0)
      const answered = await ask(2)
      await payload.update({
        collection: 'reservations',
        data: { status: 'confirmed' } as never,
        id: answered.id,
        overrideAccess: true,
        user: admin as never,
      })
      for (const stay of [unanswered, answered]) {
        const { docs } = await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          overrideAccess: true,
          where: {
            and: [
              { taskSlug: { equals: 'reservationCancelLapsedStay' } },
              { 'input.id': { equals: String(stay.id) } },
            ],
          },
        })
        expect(docs).toHaveLength(1)
        // Its time is up.
        await payload.update({
          collection: 'payload-jobs',
          data: { waitUntil: new Date(Date.now() - 1000).toISOString() },
          id: docs[0]!.id,
          overrideAccess: true,
        })
        await payload.jobs.runByID({ id: docs[0]!.id, overrideAccess: true })
      }
      const getStatus = async (id: number | string) =>
        (
          await payload.findByID({
            collection: 'reservations',
            depth: 0,
            id,
            overrideAccess: true,
          })
        ).status
      expect(await getStatus(unanswered.id)).toBe('cancelled')
      expect(await getStatus(answered.id)).toBe('confirmed')
      await payload.update({
        collection: 'reservations',
        data: { status: 'cancelled' } as never,
        id: answered.id,
        overrideAccess: true,
      })
    } finally {
      deadlines.pendingStayHours = null
    }
  })

  /** One event per test, each on its own dates: the location has one room. */
  const withLodging = async (
    offer: 'optional' | 'required',
    nights: 'extendable' | 'fixed' = 'fixed',
    capacity = 5,
    startInHours = 300,
  ) => {
    const event = await createEvent({ capacity, startInHours })
    return payload.update({
      collection: 'events',
      id: event.id,
      data: { lodging: { nights, offer, stayTypes: [stayTypeId] } } as never,
      overrideAccess: true,
    })
  }

  const linkedStay = async (registrationId: number | string) => {
    const registration = await payload.findByID({
      collection: 'registrations',
      id: registrationId,
      depth: 0,
      overrideAccess: true,
    })
    const stayId =
      typeof registration.reservation === 'object'
        ? registration.reservation?.id
        : registration.reservation
    return stayId
      ? payload.findByID({
          collection: 'reservations',
          id: stayId,
          depth: 0,
          overrideAccess: true,
        })
      : null
  }

  it("moves the bed with the sessions a registration attends, and with a session's time", async () => {
    const event = await withLodging('optional', 'fixed', 5, 3700)
    const member = await createUser([])
    const registration = await placeRegistration({
      customerId: member.id,
      event,
      lodging: { requested: true },
      party: [],
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: sessionIds(event),
      waiverAccepted: true,
    })
    const day = (iso?: null | string) => iso?.slice(0, 10)
    const [first, second] = event.sessions!
    const before = (await linkedStay(registration.id))!
    expect(day(before.endTime)).toBe(
      day(new Date(Date.parse(second!.startTime) + 86_400_000).toISOString()),
    )

    // Dropping the second day gives back its night.
    const dropped = await call(changeRegistrationEndpoint, {
      body: { sessionIds: [first!.id] },
      routeParams: { id: String(registration.id) },
      user: member,
    })
    expect(dropped.status).toBe(200)
    const after = (await linkedStay(registration.id))!
    expect(day(after.startTime)).toBe(day(first!.startTime))
    expect(day(after.endTime)).toBe(
      day(new Date(Date.parse(first!.startTime) + 86_400_000).toISOString()),
    )
    expect(
      day((await storedRegistration(registration.id)).lodging?.checkOut),
    ).toBe(day(after.endTime))

    // Staff move the first day two days later, and the bed goes with it.
    const later = (iso: string) =>
      new Date(Date.parse(iso) + 2 * 86_400_000).toISOString()
    await payload.update({
      collection: 'events',
      data: {
        sessions: event.sessions!.map((session, index) =>
          index === 0
            ? {
                ...session,
                endTime: later(session.endTime),
                startTime: later(session.startTime),
              }
            : session,
        ),
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const moved = (await linkedStay(registration.id))!
    expect(day(moved.startTime)).toBe(day(later(first!.startTime)))
  })

  it("keeps a registration's link to its own stay, whatever a request sends", async () => {
    const withBed = async (startInHours: number) => {
      const member = await createUser([])
      const event = await withLodging('optional', 'fixed', 5, startInHours)
      const placed = await placeRegistration({
        customerId: member.id,
        event,
        lodging: { requested: true },
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      })
      return { registration: placed, stay: (await linkedStay(placed.id))! }
    }
    // The location has one room: each booking on dates no other test takes.
    const mine = await withBed(4600)
    const theirs = await withBed(4750)
    const bookings = await createUser(['reservation:bookings'])

    // The link decides which stay a cancellation frees and which a party
    // change is copied to, so it is the module's to set, never a request's.
    await payload.update({
      collection: 'registrations',
      id: mine.registration.id,
      data: { reservation: theirs.stay.id } as never,
      user: bookings as never,
      overrideAccess: false,
    })
    expect(
      getId((await storedRegistration(mine.registration.id)).reservation),
    ).toBe(mine.stay.id)

    // Cancelling the registration then frees its own bed, not another's.
    await payload.update({
      collection: 'registrations',
      id: mine.registration.id,
      data: { status: 'cancelled' } as never,
      user: bookings as never,
      overrideAccess: false,
    })
    expect((await linkedStay(theirs.registration.id))!.status).not.toBe(
      'cancelled',
    )
  })

  it("books a pending stay for the event's nights with a confirmed registration, the staying party copied", async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-linked-stay-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    const event = await withLodging('optional')
    const member = await createUser([])
    const registration = await placeRegistration({
      customerId: member.id,
      event,
      lodging: { requested: true },
      party: [
        { ageGroup: 'adult', name: 'Stays', needsBed: true },
        { ageGroup: 'adult', name: 'Commutes', needsBed: false },
      ] as never,
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: sessionIds(event),
      waiverAccepted: true,
    })
    expect(registration.status).toBe('confirmed')
    expect(registration.reservation).toBeTruthy()
    // The bed is acknowledged with the registration, read in the
    // transaction that is still placing both.
    expect(
      (await mailTo(sinkDir, member.email)).map((message) => message.subject),
    ).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^We received your stay request/),
      ]),
    )
    mail.sink = previousSink

    const stay = await linkedStay(registration.id)
    expect(stay?.status).toBe('pending')
    expect(stay?.purpose).toBe('event-attendance')
    expect(stay?.registration).toBe(registration.id)
    expect(stay?.resource).toBe(roomId)
    expect(stay?.waiverAccepted).toBe(true)
    expect(stay?.party?.map((row) => row.name)).toEqual(['Stays'])
    expect(stay?.guestCount).toBe(2)
    const firstDay = event.sessions![0]!.startTime.slice(0, 10)
    expect(stay?.startTime.slice(0, 10)).toBe(firstDay)
    expect(
      (new Date(stay!.endTime!).getTime() -
        new Date(stay!.startTime).getTime()) /
        HOUR,
    ).toBe(48)

    // The desk shows the bed: the house while its coordinator has not
    // confirmed it, and the room once they have.
    const stored = await payload.findByID({
      collection: 'registrations',
      depth: 0,
      id: registration.id,
      overrideAccess: true,
    })
    expect(await getStayCheckIn(payload, stored)).toMatchObject({
      requested: true,
      stay: { house: `Hall ${stamp}`, room: null, status: 'pending' },
    })
    await payload.update({
      collection: 'reservations',
      data: { status: 'confirmed' } as never,
      id: stay!.id,
      overrideAccess: true,
      user: admin as never,
    })
    expect(await getStayCheckIn(payload, stored)).toMatchObject({
      stay: { room: `Dorm ${stamp}`, status: 'confirmed' },
    })
  })

  it("books a visitor's bed with their party as their own stay, and one paid online only from an account", async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-visitor-bed-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    const event = await withLodging('optional', 'fixed', 5, 3100)
    const address = `bunking-visitor-${stamp}@example.test`
    const ask = (email: string) =>
      call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email, name: 'Bea Bunker' },
          lodging: { requested: true },
          party: [
            { ageGroup: 'adult', name: 'Bunkmate', needsBed: true },
            { ageGroup: 'minor', name: 'Day Visitor', needsBed: false },
          ],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
    try {
      const placed = await ask(address)
      expect(placed.status).toBe(201)
      const [bunking] = await visitorsRegistrations(event, address)
      expect((await storedRegistration(bunking!.id)).guestCount).toBe(3)
      const stay = await linkedStay(bunking!.id)
      expect(stay).toMatchObject({
        guest: { email: address, name: 'Bea Bunker' },
        guestCount: 2,
        status: 'pending',
      })
      expect(stay?.customer ?? null).toBeNull()
      expect(stay?.bookedBy ?? null).toBeNull()
      expect(stay?.party?.map((row) => row.name)).toEqual(['Bunkmate'])
      // Told of the bed as a member is, and pointed at its page.
      const told = (await mailTo(sinkDir, address)).map((sent) => sent.text)
      expect(told.join('\n')).toContain(`/stays/${String(stay!.id)}?key=`)
    } finally {
      mail.sink = previousSink
    }

    await payload.update({
      collection: 'events',
      data: {
        lodging: {
          offer: 'optional',
          pricing: {
            amount: 3000,
            currency: 'usd',
            mode: 'fixed',
            settlement: 'now',
            unit: 'per-party-per-night',
          },
          stayTypes: [stayTypeId],
        },
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const online = await ask(`other-${address}`)
    expect(online.status).toBe(400)
    expect(online.refusal?.key).toBe('reservation.refusals.signInToPayOnline')
  })

  it("refuses a visitor's bed as not set up while no stay type is active", async () => {
    const event = await withLodging('optional', 'fixed', 5, 3200)
    // The int files run one at a time, and the types are restored in `finally`.
    const active = await payload.find({
      collection: 'stay-types',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      where: { active: { equals: true } },
    })
    const setActive = (value: boolean) =>
      Promise.all(
        active.docs.map((type) =>
          payload.update({
            collection: 'stay-types',
            data: { active: value } as never,
            id: type.id,
            overrideAccess: true,
          }),
        ),
      )
    await setActive(false)
    try {
      const unset = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email: `unset-bed-${stamp}@example.test`, name: 'Una Set' },
          lodging: { requested: true },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
      expect(unset.status).toBe(400)
      expect(unset.refusal?.key).toBe('reservation.refusals.notSetUp')
    } finally {
      await setActive(true)
    }
  })

  it('requires the bed when the event does, and refuses the registration when no room is free', async () => {
    const event = await withLodging('required', 'fixed', 5, 500)
    const first = await createUser([])
    const second = await createUser([])
    const noBed = createPayloadRequest({ user: first as never, payload })
    await expect(
      placeRegistration({
        customerId: first.id,
        event,
        lodging: { requested: false },
        party: [],
        req: await noBed,
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      }),
    ).rejects.toThrow(/lodging is required/)

    const housed = await placeRegistration({
      customerId: first.id,
      event,
      lodging: { requested: true },
      party: [],
      req: await createPayloadRequest({ user: first as never, payload }),
      sessionIds: sessionIds(event),
      waiverAccepted: true,
    })
    expect(housed.reservation).toBeTruthy()

    await expect(
      placeRegistration({
        customerId: second.id,
        event,
        lodging: { requested: true },
        party: [],
        req: await createPayloadRequest({ user: second as never, payload }),
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      }),
    ).rejects.toThrow(/No room is available/)
    const none = await payload.find({
      collection: 'registrations',
      depth: 0,
      where: {
        and: [
          { event: { equals: event.id } },
          { customer: { equals: second.id } },
        ],
      },
      overrideAccess: true,
    })
    expect(none.totalDocs).toBe(0)

    await payload.update({
      collection: 'registrations',
      id: housed.id,
      data: { status: 'cancelled' } as never,
      user: admin as never,
      overrideAccess: true,
    })
    expect((await linkedStay(housed.id))?.status).toBe('cancelled')
  })

  it('answers a visitor who asks for a bed alike, new or registered, with a room free and with none', async () => {
    const event = await withLodging('optional', 'fixed', 5, 5300)
    const ask = (email: string, requested = true) =>
      call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          guest: { email, name: 'Bo Bed' },
          lodging: { requested },
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: null,
      })
    const getAnswer = (answer: Awaited<ReturnType<typeof ask>>) => ({
      body: answer.body,
      key: answer.refusal?.key ?? null,
      status: answer.status,
    })
    const registered = `bed-registered-${stamp}@example.test`
    const first = `bed-first-${stamp}@example.test`
    const second = `bed-second-${stamp}@example.test`
    expect((await ask(registered, false)).status).toBe(201)

    // A room free: the same success for both; the new address takes the
    // location's only room.
    const sent = { body: { sent: true }, key: null, status: 201 }
    expect([
      getAnswer(await ask(registered)),
      getAnswer(await ask(first)),
    ]).toEqual([sent, sent])
    const [placed] = await visitorsRegistrations(event, first)
    expect(await linkedStay(placed!.id)).toBeTruthy()

    // No room left: "no room" for both, decided before either address is
    // looked up.
    const noRoom = {
      body: null,
      key: 'reservation.refusals.noRoom',
      status: 409,
    }
    expect([
      getAnswer(await ask(second)),
      getAnswer(await ask(registered)),
    ]).toEqual([noRoom, noRoom])
    expect(await visitorsRegistrations(event, second)).toEqual([])
    expect(await visitorsRegistrations(event, registered)).toHaveLength(1)
  })

  it("counts an evening session's night on the location's clock, not on UTC's", async () => {
    const CHICAGO = 'America/Chicago'
    const before = await payload.findByID({
      collection: 'locations',
      id: locationId,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'locations',
      data: { timezone: CHICAGO } as never,
      id: locationId,
      overrideAccess: true,
    })
    try {
      const event = await withLodging('optional', 'fixed', 5, 1500)
      const day = getDayInZone(event.sessions![0]!.startTime, CHICAGO)
      // 20:00 in Chicago is past midnight in UTC: the next day there.
      const start = getInstantInZone(day, '20:00', CHICAGO)
      expect(start.toISOString().slice(0, 10)).not.toBe(day)
      const evening = await payload.update({
        collection: 'events',
        data: {
          sessions: [
            {
              capacity: 5,
              endTime: new Date(start.getTime() + 2 * HOUR).toISOString(),
              label: 'Evening',
              startTime: start.toISOString(),
            },
          ],
        } as never,
        id: event.id,
        overrideAccess: true,
      })
      const member = await createUser([])
      const registration = await placeRegistration({
        customerId: member.id,
        event: evening,
        lodging: { requested: true },
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: sessionIds(evening),
        waiverAccepted: true,
      })
      const next = new Date(`${day}T00:00:00Z`)
      next.setUTCDate(next.getUTCDate() + 1)
      expect(registration.lodging?.checkIn?.slice(0, 10)).toBe(day)
      expect(registration.lodging?.checkOut?.slice(0, 10)).toBe(
        next.toISOString().slice(0, 10),
      )
    } finally {
      await payload.update({
        collection: 'locations',
        data: { timezone: before.timezone } as never,
        id: locationId,
        overrideAccess: true,
      })
    }
  })

  it('lets the guest change the nights when the event allows it, never to none or off its days', async () => {
    const event = await withLodging('optional', 'extendable', 5, 700)
    const member = await createUser([])
    const firstDay = new Date(event.sessions![0]!.startTime)
    const day = (offset: number) =>
      new Date(firstDay.getTime() + offset * 24 * HOUR)
        .toISOString()
        .slice(0, 10)
    const ask = async (lodging: { checkIn?: string; checkOut?: string }) =>
      placeRegistration({
        customerId: member.id,
        event,
        lodging: { ...lodging, requested: true },
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      })
    await expect(ask({ checkOut: day(0) })).rejects.toThrow(
      /Check-out must be after check-in/,
    )
    await expect(ask({ checkIn: day(-5), checkOut: day(-3) })).rejects.toThrow(
      /cannot end before the first session or start after the last one/,
    )

    // Two days early, and gone before the second day's night.
    const chosen = await ask({ checkIn: day(-2), checkOut: day(1) })
    const stay = await linkedStay(chosen.id)
    expect(stay?.startTime.slice(0, 10)).toBe(day(-2))
    expect(stay?.endTime?.slice(0, 10)).toBe(day(1))

    // Staff move the first session a day later: the guest's dates stand.
    await payload.update({
      collection: 'events',
      data: {
        sessions: event.sessions!.map((session, index) =>
          index === 0
            ? {
                ...session,
                endTime: new Date(
                  Date.parse(session.endTime) + 24 * HOUR,
                ).toISOString(),
                startTime: new Date(
                  Date.parse(session.startTime) + 24 * HOUR,
                ).toISOString(),
              }
            : session,
        ),
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const kept = await linkedStay(chosen.id)
    expect(kept?.startTime).toBe(stay?.startTime)
    expect(kept?.endTime).toBe(stay?.endTime)
  })

  it('refuses a guest the sessions their own dates miss, and tells the coordinators when the event leaves those dates', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-bed-left-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await withLodging('optional', 'extendable', 5, 8300)
      const member = await createUser([])
      const [first, second] = event.sessions!
      const day = (iso: string, offset = 0) =>
        new Date(Date.parse(iso) + offset * 24 * HOUR)
          .toISOString()
          .slice(0, 10)
      // The first day alone, with a bed from two days before.
      const registration = await placeRegistration({
        customerId: member.id,
        event,
        lodging: {
          checkIn: day(first!.startTime, -2),
          checkOut: day(first!.startTime),
          requested: true,
        },
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: [first!.id!],
        waiverAccepted: true,
      })
      const booked = (await linkedStay(registration.id))!

      // The second day alone: the bed has none of it.
      const refused = await call(changeRegistrationEndpoint, {
        body: { sessionIds: [second!.id] },
        routeParams: { id: String(registration.id) },
        user: member,
      })
      expect(refused.status).toBe(409)
      expect(
        (await storedRegistration(registration.id)).sessions?.map(
          ({ session }) => session,
        ),
      ).toEqual([first!.id])

      // Staff move the event by a week.
      const later = (iso: string) =>
        new Date(Date.parse(iso) + 7 * 24 * HOUR).toISOString()
      await payload.update({
        collection: 'events',
        data: {
          sessions: event.sessions!.map((session) => ({
            ...session,
            endTime: later(session.endTime),
            startTime: later(session.startTime),
          })),
        } as never,
        id: event.id,
        overrideAccess: true,
      })
      expect((await linkedStay(registration.id))!.startTime).toBe(
        booked.startTime,
      )
      const [notice, ...more] = (await mailTo(sinkDir, admin.email)).filter(
        ({ subject }) => subject.includes(event.title),
      )
      expect(more).toEqual([])
      expect(notice!.subject).toMatch(/^Check the stay of .+ at /)
      expect(notice!.text.replace(/\s+/g, ' ')).toContain(
        "on dates that differ from the event's own nights, so the stay was not moved. Please check the dates with the guest.",
      )
      expect(notice!.text).not.toMatch(/chose|no bed/i)
    } finally {
      mail.sink = previousSink
    }
  })

  it('tells the coordinators that no room is free for the new nights of a bed whose event moved', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-bed-stuck-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const week = 7 * 24
      const event = await withLodging('optional', 'fixed', 5, 9500)
      const next = await withLodging('optional', 'fixed', 5, 9500 + week)
      const book = async (at: Event) => {
        const member = await createUser([])
        return placeRegistration({
          customerId: member.id,
          event: at,
          lodging: { requested: true },
          party: [],
          req: await createPayloadRequest({ user: member as never, payload }),
          sessionIds: sessionIds(at),
          waiverAccepted: true,
        })
      }
      const registration = await book(event)
      const booked = (await linkedStay(registration.id))!
      // The one room is taken a week later.
      expect(await linkedStay((await book(next)).id)).toBeTruthy()

      const later = (iso: string) =>
        new Date(Date.parse(iso) + week * HOUR).toISOString()
      await payload.update({
        collection: 'events',
        data: {
          sessions: event.sessions!.map((session) => ({
            ...session,
            endTime: later(session.endTime),
            startTime: later(session.startTime),
          })),
        } as never,
        id: event.id,
        overrideAccess: true,
      })
      expect((await linkedStay(registration.id))!.startTime).toBe(
        booked.startTime,
      )
      const [notice, ...more] = (await mailTo(sinkDir, admin.email)).filter(
        ({ subject }) => /^(Check the stay of|No bed for) /.test(subject),
      )
      expect(more).toEqual([])
      expect(notice!.subject).toMatch(/^Check the stay of .+ at /)
      expect(notice!.text.replace(/\s+/g, ' ')).toContain(
        'for the new nights, so the stay was not moved. Find a room, or tell the guest there is none.',
      )
    } finally {
      mail.sink = previousSink
    }
  })

  it('tells the coordinators nothing of a bed whose guest canceled before the event moved', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-bed-canceled-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await withLodging('optional', 'extendable', 5, 8700)
      const member = await createUser([])
      const [first] = event.sessions!
      const day = (iso: string, offset = 0) =>
        new Date(Date.parse(iso) + offset * 24 * HOUR)
          .toISOString()
          .slice(0, 10)
      const registration = await placeRegistration({
        customerId: member.id,
        event,
        lodging: {
          checkIn: day(first!.startTime, -2),
          checkOut: day(first!.startTime),
          requested: true,
        },
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: [first!.id!],
        waiverAccepted: true,
      })
      await payload.update({
        collection: 'registrations',
        data: { status: 'cancelled' } as never,
        id: registration.id,
        overrideAccess: true,
      })
      const later = (iso: string) =>
        new Date(Date.parse(iso) + 7 * 24 * HOUR).toISOString()
      await payload.update({
        collection: 'events',
        data: {
          sessions: event.sessions!.map((session) => ({
            ...session,
            endTime: later(session.endTime),
            startTime: later(session.startTime),
          })),
        } as never,
        id: event.id,
        overrideAccess: true,
      })
      // Its copied times follow the event all the same.
      expect(
        (await storedRegistration(registration.id)).sessions?.[0]?.startTime,
      ).toBe(later(first!.startTime))
      expect(
        (await mailTo(sinkDir, admin.email)).filter((notice) =>
          /^(Check the stay of|No bed for) /.test(notice.subject),
        ),
      ).toEqual([])
    } finally {
      mail.sink = previousSink
    }
  })

  it('keeps the dates staff gave a bed when a session moves after', async () => {
    const event = await withLodging('optional', 'fixed', 5, 6100)
    const member = await createUser([])
    const registration = await placeRegistration({
      customerId: member.id,
      event,
      lodging: { requested: true },
      party: [],
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: sessionIds(event),
      waiverAccepted: true,
    })
    const booked = (await linkedStay(registration.id))!
    // Staff give the guest one night more, on the stay itself.
    const endTime = new Date(
      Date.parse(booked.endTime!) + 24 * HOUR,
    ).toISOString()
    const bookings = await createUser(['reservation:bookings'])
    await payload.update({
      collection: 'reservations',
      data: { endTime } as never,
      id: booked.id,
      overrideAccess: false,
      user: bookings as never,
    })
    await payload.update({
      collection: 'events',
      data: {
        sessions: event.sessions!.map((session, index) =>
          index === 0
            ? {
                ...session,
                endTime: new Date(
                  Date.parse(session.endTime) - 24 * HOUR,
                ).toISOString(),
                startTime: new Date(
                  Date.parse(session.startTime) - 24 * HOUR,
                ).toISOString(),
              }
            : session,
        ),
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const kept = (await linkedStay(registration.id))!
    expect(kept.startTime).toBe(booked.startTime)
    expect(kept.endTime).toBe(endTime)
  })

  it('books the stay when a waitlisted registration is promoted, and follows a party change', async () => {
    const event = await withLodging('optional', 'fixed', 1, 900)
    const holder = await createUser([])
    const waiting = await createUser([])
    const held = await placeRegistration({
      customerId: holder.id,
      event,
      lodging: { requested: false },
      party: [],
      req: await createPayloadRequest({ user: holder as never, payload }),
      sessionIds: sessionIds(event),
      waiverAccepted: true,
    })
    const queued = await placeRegistration({
      customerId: waiting.id,
      event,
      lodging: { requested: true },
      party: [],
      req: await createPayloadRequest({ user: waiting as never, payload }),
      sessionIds: sessionIds(event),
      waiverAccepted: true,
    })
    expect(queued.status).toBe('waitlisted')
    expect(queued.reservation).toBeFalsy()

    await payload.update({
      collection: 'registrations',
      id: held.id,
      data: { status: 'cancelled' } as never,
      user: admin as never,
      overrideAccess: true,
    })
    const promoted = await payload.findByID({
      collection: 'registrations',
      id: queued.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(promoted.status).toBe('confirmed')
    // The bed is booked after the cancellation commits, by the job it
    // queued, never inside it.
    expect(promoted.reservation).toBeFalsy()
    expect(await queuedLinkedStays(queued.id)).toBe(1)
    expect(
      await bookLinkedStay({
        id: queued.id,
        req: await createPayloadRequest({ payload }),
      }),
    ).toBe('booked')
    expect((await linkedStay(queued.id))?.status).toBe('pending')
    expect(
      await bookLinkedStay({
        id: queued.id,
        req: await createPayloadRequest({ payload }),
      }),
    ).toBe('skipped')

    // The party changes through the change endpoint (over the one seat,
    // so staff with a reason); the stay follows.
    const grown = await call(changeRegistrationEndpoint, {
      body: {
        party: [{ ageGroup: 'minor', name: 'Robin', needsBed: true }],
        reason: 'A minor on a lap.',
      },
      routeParams: { id: String(queued.id) },
      user: admin,
    })
    expect(grown.status).toBe(200)
    const stay = await linkedStay(queued.id)
    expect(stay?.party?.map((row) => row.name)).toEqual(['Robin'])
  })

  it('stands a registration confirmed by hand without a bed when none is free, and tells the coordinators', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-no-bed-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await withLodging('optional', 'fixed', 1, 1100)
      const housed = await createUser([])
      const waiting = await createUser([])
      const first = await placeRegistration({
        customerId: housed.id,
        event,
        lodging: { requested: true },
        party: [],
        req: await createPayloadRequest({ user: housed as never, payload }),
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      })
      expect(first.reservation).toBeTruthy()
      const queued = await placeRegistration({
        customerId: waiting.id,
        event,
        lodging: { requested: true },
        party: [],
        req: await createPayloadRequest({ user: waiting as never, payload }),
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      })
      expect(queued.status).toBe('waitlisted')

      // Staff confirm over the seat in the admin. The one room is taken,
      // and the confirmation stands all the same.
      const confirmed = await payload.update({
        collection: 'registrations',
        id: queued.id,
        data: { overrideReason: 'A volunteer.', status: 'confirmed' } as never,
        overrideAccess: true,
        user: admin as never,
      })
      expect(confirmed.status).toBe('confirmed')
      expect(await queuedLinkedStays(queued.id)).toBe(1)

      expect(
        await bookLinkedStay({
          id: queued.id,
          req: await createPayloadRequest({ payload }),
        }),
      ).toBe('no-room')
      const after = await payload.findByID({
        collection: 'registrations',
        id: queued.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(after.status).toBe('confirmed')
      expect(after.reservation).toBeFalsy()
      expect(
        (await mailTo(sinkDir, admin.email)).filter((notice) =>
          notice.subject.startsWith('No bed for'),
        ),
      ).toHaveLength(1)
    } finally {
      mail.sink = previousSink
    }
  })

  it('lets a stay on its own and a stay with a registration take the last unit one at a time', async () => {
    const member = await createUser([])
    const req = () => createPayloadRequest({ user: member as never, payload })
    const snapshot = await freezeWaiver(await req(), waiverId)
    const start = new Date(Date.now() + 3000 * HOUR)
    const night = (offset: number) =>
      new Date(start.getTime() + offset * 24 * HOUR).toISOString()
    const stay = async (context?: { skipReservationHooks: true }) =>
      placeStay({
        ...(context ? { context } : {}),
        data: {
          customer: member.id,
          party: [],
          payment: { amountAgreed: 0, currency: 'usd' },
          purpose: 'family-visit',
          waiverAccepted: true,
        },
        endTime: night(2),
        locationId,
        req: await req(),
        startTime: night(0),
        stayTypeId,
        waiverSnapshotId: snapshot.id,
      })
    // Booked with a registration, the stay passes the plugin's checks by;
    // the room lock is what keeps the two from both taking the room.
    const outcomes = await Promise.allSettled([
      stay(),
      stay({ skipReservationHooks: true }),
    ])
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1)
    const refused = outcomes.find((o) => o.status === 'rejected') as
      | PromiseRejectedResult
      | undefined
    expect(String(refused?.reason?.message)).toMatch(/No room is available/)
  })

  it('counts a shared room by the busiest night, so stays that never meet leave its bed free', async () => {
    const member = await createUser([])
    const req = () => createPayloadRequest({ user: member as never, payload })
    const snapshot = await freezeWaiver(await req(), waiverId)
    const dorm = await payload.create({
      collection: 'locations',
      data: { name: `Dorm ${stamp}`, slug: `dorm-${stamp}` } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: dorm.id,
        name: `Dorm room ${stamp}`,
        quantity: 2,
        services: [stayTypeId],
      } as never,
      overrideAccess: true,
    })
    const start = new Date(Date.now() + 3200 * HOUR)
    const night = (offset: number) =>
      new Date(start.getTime() + offset * 24 * HOUR).toISOString()
    // Requested on its own, so the plugin's own check runs as well.
    const stay = async (from: number, to: number) =>
      placeStay({
        data: {
          customer: member.id,
          party: [],
          payment: { amountAgreed: 0, currency: 'usd' },
          purpose: 'family-visit',
          waiverAccepted: true,
        },
        endTime: night(to),
        locationId: dorm.id,
        req: await req(),
        startTime: night(from),
        stayTypeId,
        waiverSnapshotId: snapshot.id,
      })

    await stay(0, 2)
    await stay(2, 4)
    await expect(stay(0, 4)).resolves.toBeTruthy()
    await expect(stay(1, 3)).rejects.toThrow(/No room is available/)
  })

  it('keeps a stay type’s buffer times free around a stay, as the plugin’s own check does', async () => {
    const member = await createUser([])
    const req = () => createPayloadRequest({ user: member as never, payload })
    const snapshot = await freezeWaiver(await req(), waiverId)
    const tidied = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        bufferTimeAfter: 60,
        duration: 60,
        name: `Tidied ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    try {
      const cottage = await payload.create({
        collection: 'locations',
        data: { name: `Cottage ${stamp}`, slug: `cottage-${stamp}` } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: cottage.id,
          name: `Cottage room ${stamp}`,
          quantity: 1,
          services: [tidied.id],
        } as never,
        overrideAccess: true,
      })
      const start = new Date(Date.now() + 3300 * HOUR).getTime()
      // Booked with a registration, so only the count under the lock decides.
      const stay = async (from: number, to: number) =>
        placeStay({
          context: { skipReservationHooks: true },
          data: {
            customer: member.id,
            party: [],
            payment: { amountAgreed: 0, currency: 'usd' },
            purpose: 'family-visit',
            waiverAccepted: true,
          },
          endTime: new Date(start + to * HOUR).toISOString(),
          locationId: cottage.id,
          req: await req(),
          startTime: new Date(start + from * HOUR).toISOString(),
          stayTypeId: tidied.id,
          waiverSnapshotId: snapshot.id,
        })

      await stay(0, 48)
      // The hour after the first stay is kept for the room to be made ready.
      await expect(stay(48, 96)).rejects.toThrow(/No room is available/)
      await expect(stay(49, 96)).resolves.toBeTruthy()
    } finally {
      await payload.update({
        collection: 'stay-types',
        data: { active: false } as never,
        id: tidied.id,
        overrideAccess: true,
      })
    }
  })
  it('counts the people in a room shared by the bed, on every path that places or grows a stay', async () => {
    const member = await createUser([])
    const req = () => createPayloadRequest({ user: member as never, payload })
    const snapshot = await freezeWaiver(await req(), waiverId)
    const house = await payload.create({
      collection: 'locations',
      data: { name: `Bunkhouse ${stamp}`, slug: `bunkhouse-${stamp}` } as never,
      overrideAccess: true,
    })
    for (const name of ['East', 'West']) {
      await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          capacityMode: 'per-guest',
          location: house.id,
          name: `${name} bunks ${stamp}`,
          quantity: 4,
          services: [stayTypeId],
        } as never,
        overrideAccess: true,
      })
    }
    const start = new Date(Date.now() + 3400 * HOUR).toISOString()
    const end = new Date(Date.now() + 3448 * HOUR).toISOString()
    const stay = async (guests: number, context?: Record<string, unknown>) =>
      placeStay({
        ...(context ? { context } : {}),
        data: {
          customer: member.id,
          party: party(guests - 1),
          payment: { amountAgreed: 0, currency: 'usd' },
          purpose: 'family-visit',
          waiverAccepted: true,
        },
        endTime: end,
        locationId: house.id,
        req: await req(),
        startTime: start,
        stayTypeId,
        waiverSnapshotId: snapshot.id,
      })

    const three = await stay(3)
    // Two more do not fit beside three in four beds: the other room is free.
    const two = await stay(2)
    expect(getId(two.resource)).not.toBe(getId(three.resource))
    // A stay booked with an event passes the plugin's check by; three more
    // fit neither room.
    await expect(stay(3, { skipReservationHooks: true })).rejects.toThrow(
      /No room is available/,
    )
    // A registration's party that grows is held to the beds left.
    const grow = async (guests: number) => {
      const write = await req()
      await initTransaction(write)
      try {
        await syncLinkedStayParty({
          req: write,
          registration: {
            party: party(guests - 1).map((row) => ({ ...row, needsBed: true })),
            reservation: two.id,
          } as never,
        })
        await commitTransaction(write)
      } catch (error) {
        await killTransaction(write)
        throw error
      }
    }
    await grow(4)
    await expect(grow(5)).rejects.toThrow(/No room is available/)
    expect(
      (
        await payload.findByID({
          collection: 'reservations',
          depth: 0,
          id: two.id,
          overrideAccess: true,
        })
      ).guestCount,
    ).toBe(4)
  })
})

/** The beds queued for a registration, waiting for the job. */
const queuedLinkedStays = async (registrationId: number | string) =>
  (
    await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: BOOK_LINKED_STAY_TASK } },
          { 'input.registration': { equals: String(registrationId) } },
        ],
      },
    })
  ).totalDocs

describe('pricing and payment', () => {
  it('takes a donation beside the price, charges it on its own line once, and leaves it out of the ledger', async () => {
    const event = await createEvent({ capacity: 9, startInHours: 1150 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          invitesDonation: true,
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    // A processor that records what each checkout asked of it.
    const asked: Record<string, unknown>[] = []
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async (params: Record<string, unknown>) => {
                  asked.push(params)
                  return {
                    id: `cs_donation_${stamp}_${asked.length}`,
                    url: `https://checkout.test/${asked.length}`,
                  }
                },
                // The first page, paid and recorded before the party grows.
                retrieve: async () => ({
                  payment_intent: `pi_donation_${stamp}`,
                  payment_status: 'paid',
                  status: 'complete',
                }),
              },
            },
            customers: {
              create: async () => ({ id: `cus_donation_${stamp}` }),
            },
            paymentIntents: {
              retrieve: async (id: string) => ({
                id,
                latest_charge: { amount_refunded: 0, disputed: false },
              }),
            },
          }) as never,
      },
    ]
    type Line = { price_data: { unit_amount: number } }
    const getAmounts = (session: Record<string, unknown> | undefined) =>
      (session!.line_items as Line[]).map((line) => line.price_data.unit_amount)
    try {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: priced.id,
          donation: 1500,
          party: [],
          sessionIds: sessionIds(priced),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      expect(placed.body.payment).toMatchObject({
        amountAgreed: 1000,
        donation: 1500,
        status: 'due',
      })
      expect(placed.body.checkoutUrl).toBe('https://checkout.test/1')
      // The price and the donation, each its own line; the metadata says how
      // much of the charge is the donation, for the module that records it.
      expect(getAmounts(asked[0])).toEqual([1000, 1500])
      expect(asked[0]!.metadata).toMatchObject({
        donationAmount: '1500',
        givenWith: priced.title,
        paymentType: 'event',
      })

      // Paid: the booking's ledger holds its price alone, and the donation is
      // given.
      await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 2500,
              customer: `cus_donation_${stamp}`,
              id: `cs_donation_${stamp}_1`,
              metadata: asked[0]!.metadata,
              mode: 'payment',
              payment_intent: `pi_donation_${stamp}`,
              payment_status: 'paid',
            },
          },
          type: 'checkout.session.completed',
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
      const paid = await payload.findByID({
        collection: 'registrations',
        id: placed.body.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(paid.payment).toMatchObject({
        amountAgreed: 1000,
        amountPaid: 1000,
        donation: 1500,
        donationPaid: true,
        status: 'paid',
      })

      // Refunded in full through Stripe: whether the booking stands is a
      // person's call, so it is left paid and the refund is raised in the
      // payments inbox, naming the booking and what of the charge it holds.
      const charge = {
        amount: 2500,
        amount_captured: 2500,
        amount_refunded: 2500,
        currency: 'usd',
        id: `ch_donation_${stamp}`,
        payment_intent: `pi_donation_${stamp}`,
        refunded: true,
      }
      await REFUND_STRIPE_WEBHOOKS['charge.refunded']!({
        event: { created: 1790870400, data: { object: charge } } as never,
        req: await createPayloadRequest({ payload }),
        // Read for the charge as it stands: as sent, its one refund gone through.
        stripe: {
          charges: {
            retrieve: async () => ({
              ...charge,
              refunds: {
                data: [{ amount: 2500, status: 'succeeded' }],
                has_more: false,
              },
            }),
          },
        } as never,
      })
      const kept = await payload.findByID({
        collection: 'registrations',
        id: placed.body.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(kept.payment?.status).toBe('paid')
      const raised = await payload.find({
        collection: 'incoming-payments',
        depth: 0,
        overrideAccess: true,
        where: { reference: { equals: `pi_donation_${stamp}` } },
      })
      expect(raised.docs).toMatchObject([
        {
          amount: 2500,
          kind: 'refund',
          reverses: [
            {
              amount: 1000,
              collection: 'registrations',
              doc: String(placed.body.id),
            },
          ],
        },
      ])

      // A guest more: the difference is charged, and the donation not again.
      const grown = await call(changeRegistrationEndpoint, {
        body: { party: party(1) },
        routeParams: { id: String(placed.body.id) },
        user: member,
      })
      expect(grown.status).toBe(200)
      expect(grown.body.checkoutUrl).toBe('https://checkout.test/2')
      expect(getAmounts(asked[1])).toEqual([1000])
      expect(asked[1]!.metadata).not.toHaveProperty('donationAmount')

      // A price that does not invite a donation takes none.
      const plain = await createEvent({ capacity: 9, startInHours: 1160 })
      await payload.update({
        collection: 'events',
        id: plain.id,
        data: {
          pricing: {
            amount: 1000,
            currency: 'usd',
            mode: 'fixed',
            settlement: 'now',
            unit: 'per-person',
          },
        } as never,
        overrideAccess: true,
      })
      const refused = await call(requestRegistrationEndpoint, {
        body: {
          eventId: plain.id,
          donation: 1500,
          party: [],
          sessionIds: sessionIds(plain),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(refused.status).toBe(201)
      expect(refused.body.payment).toMatchObject({ donation: 0 })
      expect(getAmounts(asked[2])).toEqual([1000])
    } finally {
      options.processors = adapters
    }
  })

  it('names the event on the Stripe page in the member’s language, the default language’s where it has none', async () => {
    const pricing = {
      amount: 1000,
      currency: 'usd',
      mode: 'fixed',
      settlement: 'now',
      unit: 'per-person',
    }
    const titled = await createEvent({ capacity: 9, startInHours: 1170 })
    await payload.update({
      collection: 'events',
      id: titled.id,
      data: { pricing } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'events',
      id: titled.id,
      data: { title: `Feria ${stamp}` },
      locale: 'es',
      overrideAccess: true,
    })
    const untitled = await createEvent({ capacity: 9, startInHours: 1180 })
    await payload.update({
      collection: 'events',
      id: untitled.id,
      data: { pricing } as never,
      overrideAccess: true,
    })
    const member = await createUser([])
    const asked: {
      line_items: { price_data: { product_data: object } }[]
      locale?: string
    }[] = []
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async (params: (typeof asked)[number]) => {
                  asked.push(params)
                  return {
                    id: `cs_line_${stamp}_${asked.length}`,
                    url: `https://checkout.test/line/${asked.length}`,
                  }
                },
              },
            },
            customers: { create: async () => ({ id: `cus_line_${stamp}` }) },
          }) as never,
      },
    ]
    try {
      for (const event of [titled, untitled]) {
        const placed = await call(requestRegistrationEndpoint, {
          body: {
            eventId: event.id,
            locale: 'es',
            party: [],
            sessionIds: sessionIds(event),
            waiverAccepted: true,
          },
          user: member,
        })
        expect(placed.status).toBe(201)
      }
      expect(
        asked.map((session) => session.line_items[0]!.price_data.product_data),
      ).toEqual([{ name: `Feria ${stamp}` }, { name: untitled.title }])
      // The rest of the page is in the member's language either way.
      expect(asked.map((session) => session.locale)).toEqual(['es', 'es'])
    } finally {
      options.processors = adapters
    }
  })

  it('says on a booking’s payment what kind it is and whose revenue: the event’s location, by slug', async () => {
    const event = await createEvent({ startInHours: 1090 })
    expect(
      await buildBookingRevenueMetadata({
        booking: { event: event.id },
        collection: 'registrations',
        payload,
      }),
    ).toEqual({ location: `hall-${stamp}`, paymentType: 'event' })
    // Nothing to tell it from: the label is left off, and nothing fails.
    expect(
      await buildBookingRevenueMetadata({
        booking: {},
        collection: 'reservations',
        payload,
      }),
    ).toEqual({ paymentType: 'stay' })
  })

  it("records what a registration agreed to, from the price and the guest's choice, and where it stands", async () => {
    const fixed = await createEvent({ capacity: 9, startInHours: 1100 })
    await payload.update({
      collection: 'events',
      id: fixed.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: fixed.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    const registration = await placeRegistration({
      customerId: member.id,
      event: priced,
      party: party(2),
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    expect(registration.payment).toMatchObject({
      amountAgreed: 7500,
      amountPaid: 0,
      currency: 'usd',
      settlement: 'on-arrival',
      status: 'due',
    })

    // A staff discount: the agreed amount changes with its reason; a
    // payment typed into the ledger by staff settles it, stamped with who
    // typed it, and the amount paid is the ledger's sum whatever a save says.
    const discounted = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        payment: { amountAgreed: 5000, discountReason: 'Volunteer' },
      } as never,
      user: admin as never,
      overrideAccess: true,
    })
    expect(discounted.payment?.status).toBe('due')
    const settled = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        payment: {
          amountPaid: 1,
          entries: [{ amount: 5000, method: 'zelle', reference: 'Z-1' }],
        },
      } as never,
      overrideAccess: false,
      user: admin as never,
    })
    expect(settled.payment?.status).toBe('paid')
    expect(settled.payment?.amountPaid).toBe(5000)
    expect(settled.payment?.discountReason).toBe('Volunteer')
    expect(settled.payment?.entries).toHaveLength(1)
    expect(settled.payment?.entries?.[0]).toMatchObject({
      amount: 5000,
      method: 'zelle',
      reference: 'Z-1',
      source: 'staff',
    })
    expect(settled.payment?.entries?.[0]?.receivedAt).toBeTruthy()
    const typedBy = settled.payment?.entries?.[0]?.enteredBy
    expect(typeof typedBy === 'object' ? typedBy?.id : typedBy).toBe(admin.id)

    // A check typed in without its number is refused wherever it is typed.
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: {
          payment: {
            entries: [
              ...(settled.payment?.entries ?? []).map((entry) => ({
                ...entry,
                enteredBy: admin.id,
              })),
              { amount: 100, method: 'check' },
            ],
          },
        } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    // A save that does not carry the ledger keeps it.
    const noted = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { payment: { discountReason: 'Volunteer, all weekend' } } as never,
      user: admin as never,
      overrideAccess: true,
    })
    expect(noted.payment).toMatchObject({ amountPaid: 5000, status: 'paid' })
    expect(noted.payment?.entries).toHaveLength(1)

    // A member cannot change the amounts.
    const touched = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { payment: { amountPaid: 0, entries: [] } } as never,
      overrideAccess: false,
      user: member as never,
    })
    expect(touched.payment?.amountPaid).toBe(5000)
    expect(touched.payment?.entries).toHaveLength(1)

    const sliding = await createEvent({ capacity: 9, startInHours: 1200 })
    await payload.update({
      collection: 'events',
      id: sliding.id,
      data: {
        pricing: {
          maximum: 4000,
          minimum: 1000,
          mode: 'sliding',
          unit: 'per-party',
        },
      } as never,
      overrideAccess: true,
    })
    const scale = await payload.findByID({
      collection: 'events',
      id: sliding.id,
      depth: 0,
      overrideAccess: true,
    })
    await expect(
      placeRegistration({
        chosenAmount: 500,
        customerId: member.id,
        event: scale,
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: sessionIds(scale),
        waiverAccepted: true,
      }),
    ).rejects.toThrow(/at least 1000/)
    const chosen = await placeRegistration({
      chosenAmount: 3000,
      customerId: member.id,
      event: scale,
      party: party(3),
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: sessionIds(scale),
      waiverAccepted: true,
    })
    expect(chosen.payment?.amountAgreed).toBe(3000)
  })

  it('stores a suggested amount as `suggested`, and takes what the guest chooses above any minimum', async () => {
    const member = await createUser([])
    const event = await createEvent({ capacity: 9, startInHours: 1250 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1500, mode: 'suggested', unit: 'per-person' },
      } as never,
      overrideAccess: true,
    })
    const { rows } = (await payload.db.drizzle.execute(
      sql`select pricing_mode::text as mode from events where id = ${event.id}
       union all
       select version_pricing_mode::text from _events_v
       where parent_id = ${event.id} and latest`,
    )) as unknown as { rows: { mode: string }[] }
    expect(rows.map((row) => row.mode)).toEqual(['suggested', 'suggested'])
    const suggested = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const place = async (chosenAmount: number) =>
      placeRegistration({
        chosenAmount,
        customerId: member.id,
        event: suggested,
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: sessionIds(suggested),
        waiverAccepted: true,
      })
    // Zero is a choice where no minimum is set.
    expect((await place(0)).payment?.amountAgreed).toBe(0)
  })

  it('prices a bed on the guest’s own dates by the nights chosen, and keeps the amount when staff change them', async () => {
    const stayType = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Own dates bunk ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: locationId,
        name: `Own dates dorm ${stamp}`,
        quantity: 5,
        services: [stayType.id],
      } as never,
      overrideAccess: true,
    })
    const event = await createEvent({ capacity: 9, startInHours: 6200 })
    const offering = await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        lodging: {
          nights: 'extendable',
          offer: 'optional',
          pricing: { amount: 1500, mode: 'fixed', unit: 'per-party-per-night' },
          stayTypes: [stayType.id],
        },
      } as never,
      overrideAccess: true,
    })
    const firstDay = new Date(offering.sessions![0]!.startTime)
    const day = (offset: number) =>
      new Date(firstDay.getTime() + offset * 24 * HOUR)
        .toISOString()
        .slice(0, 10)
    const stayOf = async (checkIn: string, checkOut: string) => {
      const member = await createUser([])
      const registration = await placeRegistration({
        customerId: member.id,
        event: offering,
        lodging: { checkIn, checkOut, requested: true },
        party: [],
        req: await createPayloadRequest({ user: member as never, payload }),
        sessionIds: sessionIds(offering),
        waiverAccepted: true,
      })
      return payload.findByID({
        collection: 'reservations',
        id:
          typeof registration.reservation === 'object'
            ? registration.reservation!.id
            : registration.reservation!,
        depth: 0,
        overrideAccess: true,
      })
    }
    // The event's own nights are two. One night, then four.
    const short = await stayOf(day(0), day(1))
    expect(short.payment?.amountAgreed).toBe(1500)
    const long = await stayOf(day(-2), day(2))
    expect(long.payment?.amountAgreed).toBe(6000)

    // Staff give the short stay a night more: the amount is theirs to set.
    const bookings = await createUser(['reservation:bookings'])
    const longer = await payload.update({
      collection: 'reservations',
      data: {
        endTime: new Date(Date.parse(short.endTime!) + 24 * HOUR).toISOString(),
      } as never,
      id: short.id,
      overrideAccess: false,
      user: bookings as never,
    })
    expect(longer.endTime?.slice(0, 10)).toBe(day(2))
    expect(longer.payment?.amountAgreed).toBe(1500)
  })

  it("prices a linked stay from the event's lodging price over the nights, else the stay type's", async () => {
    const stayType = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Priced bunk ${stamp}`,
        pricing: { amount: 1000, mode: 'fixed', unit: 'per-person-per-night' },
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    const room = await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: locationId,
        name: `Priced dorm ${stamp}`,
        quantity: 5,
        services: [stayType.id],
      } as never,
      overrideAccess: true,
    })
    void room
    const event = await createEvent({ capacity: 9, startInHours: 1300 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        lodging: {
          nights: 'fixed',
          offer: 'optional',
          pricing: { amount: 1500, mode: 'fixed', unit: 'per-party-per-night' },
          stayTypes: [stayType.id],
        },
      } as never,
      overrideAccess: true,
    })
    const offering = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    const registration = await placeRegistration({
      customerId: member.id,
      event: offering,
      lodging: { requested: true },
      party: [{ ageGroup: 'adult', name: 'Stays', needsBed: true }] as never,
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: sessionIds(offering),
      waiverAccepted: true,
    })
    const stayId =
      typeof registration.reservation === 'object'
        ? registration.reservation?.id
        : registration.reservation
    const stay = await payload.findByID({
      collection: 'reservations',
      id: stayId!,
      depth: 0,
      overrideAccess: true,
    })
    // Two sessions a day apart: two nights, per party.
    expect(stay.payment?.amountAgreed).toBe(3000)
    expect(stay.payment?.status).toBe('due')

    await payload.update({
      collection: 'events',
      id: event.id,
      data: { lodging: { pricing: { mode: 'inherit' } } } as never,
      overrideAccess: true,
    })
    const inheriting = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const other = await createUser([])
    const second = await placeRegistration({
      customerId: other.id,
      event: inheriting,
      lodging: { requested: true },
      party: [
        { ageGroup: 'adult', name: 'Stays too', needsBed: true },
      ] as never,
      req: await createPayloadRequest({ user: other as never, payload }),
      sessionIds: sessionIds(inheriting),
      waiverAccepted: true,
    })
    const secondStayId =
      typeof second.reservation === 'object'
        ? second.reservation?.id
        : second.reservation
    const secondStay = await payload.findByID({
      collection: 'reservations',
      id: secondStayId!,
      depth: 0,
      overrideAccess: true,
    })
    // The stay type's: 1000 per person per night, two people, two nights.
    expect(secondStay.payment?.amountAgreed).toBe(4000)
  })

  it('records a Stripe payment from the webhook and releases an unpaid seat on expiry', async () => {
    const event = await createEvent({ capacity: 1, startInHours: 1400 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1200, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const waiting = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    const queued = await placeRegistration({
      customerId: waiting.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: waiting as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    expect(queued.status).toBe('waitlisted')

    // Without a processor configured, no page can open; the booking still
    // records what is due. The dev config has one; it is taken away for
    // the one call through the options the plugin remembered.
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = []
    try {
      await expect(
        call(registrationCheckoutEndpoint, {
          body: {},
          routeParams: { id: String(registration.id) },
          user: payer,
        }),
      ).resolves.toMatchObject({ status: 503 })
    } finally {
      options.processors = adapters
    }

    const stripe = stripeThatPaidWith('link') as never
    const session = (overrides: Record<string, unknown>) => ({
      data: {
        object: {
          amount_total: 1200,
          customer: 'cus_test',
          id: 'cs_test_1',
          metadata: {
            bookingCollection: 'registrations',
            bookingId: String(registration.id),
          },
          mode: 'payment',
          payment_intent: 'pi_test_1',
          payment_status: 'paid',
          ...overrides,
        },
      },
      type: 'checkout.session.completed',
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { payment: { checkoutId: 'cs_test_1' } } as never,
      overrideAccess: true,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: session({}) as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    const paid = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    // What paid is read from the charge: a wallet over a card is a card,
    // and the processor's name for it is kept beside the reference.
    expect(paid.payment).toMatchObject({
      amountPaid: 1200,
      entries: [
        {
          amount: 1200,
          enteredBy: null,
          method: 'card',
          processorMethod: 'link',
          reference: 'pi_test_1',
          source: 'processor',
        },
      ],
      status: 'paid',
      paymentId: 'pi_test_1',
      processor: 'stripe',
    })
    // Delivered twice, recorded once.
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: session({}) as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect(
      (
        await payload.findByID({
          collection: 'registrations',
          id: registration.id,
          depth: 0,
          overrideAccess: true,
        })
      ).payment?.amountPaid,
    ).toBe(1200)
    const account = await payload.findByID({
      collection: 'users',
      id: payer.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(account.stripeCustomerId).toBe('cus_test')

    // An expiry after payment changes nothing; before payment it frees the seat.
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.expired']!({
      event: { ...session({}), type: 'checkout.session.expired' } as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect(
      (
        await payload.findByID({
          collection: 'registrations',
          id: registration.id,
          depth: 0,
          overrideAccess: true,
        })
      ).status,
    ).toBe('confirmed')

    const other = await createEvent({ capacity: 1, startInHours: 1500 })
    await payload.update({
      collection: 'events',
      id: other.id,
      data: {
        pricing: { amount: 1200, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const otherPriced = await payload.findByID({
      collection: 'events',
      id: other.id,
      depth: 0,
      overrideAccess: true,
    })
    const unpaid = await placeRegistration({
      customerId: payer.id,
      event: otherPriced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(otherPriced),
      waiverAccepted: true,
    })
    const next = await placeRegistration({
      customerId: waiting.id,
      event: otherPriced,
      party: [],
      req: await createPayloadRequest({ user: waiting as never, payload }),
      sessionIds: sessionIds(otherPriced),
      waiverAccepted: true,
    })
    await payload.update({
      collection: 'registrations',
      id: unpaid.id,
      data: { payment: { checkoutId: 'cs_test_2' } } as never,
      overrideAccess: true,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.expired']!({
      event: {
        ...session({
          id: 'cs_test_2',
          metadata: {
            bookingCollection: 'registrations',
            bookingId: String(unpaid.id),
          },
        }),
        type: 'checkout.session.expired',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect(
      (
        await payload.findByID({
          collection: 'registrations',
          id: unpaid.id,
          depth: 0,
          overrideAccess: true,
        })
      ).status,
    ).toBe('cancelled')
    // A booking cancelled with money due has its page closed by a job once
    // the cancellation commits, never inside it; one Stripe expired or one
    // paid has no page to close.
    const closing = async (sessionId: string) =>
      (
        await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          overrideAccess: true,
          where: {
            and: [
              { taskSlug: { equals: EXPIRE_CHECKOUT_TASK } },
              { 'input.session': { equals: sessionId } },
            ],
          },
        })
      ).totalDocs
    expect(await closing('cs_test_2')).toBe(0)
    // The released seat went to the next in line.
    expect(
      (
        await payload.findByID({
          collection: 'registrations',
          id: next.id,
          depth: 0,
          overrideAccess: true,
        })
      ).status,
    ).toBe('confirmed')
    await payload.update({
      collection: 'registrations',
      id: next.id,
      data: { payment: { checkoutId: 'cs_test_3' } } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'registrations',
      id: next.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: true,
    })
    expect(await closing('cs_test_3')).toBe(1)
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: true,
    })
    expect(await closing('cs_test_1')).toBe(0)
  })
})

describe('a page paid after its registration was cancelled', () => {
  it('records nothing on the registration and raises the money in the payments inbox', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1650 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        payment: { checkoutId: 'cs_cancelled_1' },
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: true,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 1800,
            currency: 'usd',
            customer: 'cus_cancelled',
            id: 'cs_cancelled_1',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: String(registration.id),
            },
            mode: 'payment',
            payment_intent: 'pi_cancelled_1',
            payment_status: 'paid',
          },
        },
        type: 'checkout.session.completed',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const after = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.status).toBe('cancelled')
    expect(after.payment?.status).not.toBe('paid')
    const raised = await payload.find({
      collection: 'incoming-payments',
      where: { reference: { equals: 'pi_cancelled_1' } },
      depth: 0,
      overrideAccess: true,
    })
    expect(raised.totalDocs).toBe(1)
    expect(raised.docs[0]).toMatchObject({ amount: 1800 })
  })
})

describe('a page paid after its registration was deleted', () => {
  it('closes the page, raises the money in the payments inbox, and answers every event of it', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1655 })
    const priced = (await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    const payer = await createUser([])
    const registration = await register(payer, priced)
    const checkoutId = `cs_deleted_${stamp}`
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { payment: { checkoutId } } as never,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'registrations',
      id: registration.id,
      overrideAccess: true,
      user: admin as never,
    })
    const { docs: closing } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: EXPIRE_CHECKOUT_TASK } },
          { 'input.session': { equals: checkoutId } },
        ],
      },
    })
    expect(closing).toHaveLength(1)

    const deliver = async (type: string, paymentStatus: string) =>
      RESERVATION_STRIPE_WEBHOOKS[type]!({
        event: {
          data: {
            object: {
              amount_total: 1800,
              currency: 'usd',
              id: checkoutId,
              metadata: {
                bookingCollection: 'registrations',
                bookingId: String(registration.id),
              },
              mode: 'payment',
              payment_intent: `pi_deleted_${stamp}`,
              payment_status: paymentStatus,
            },
          },
          type,
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
    for (const [type, status] of [
      ['checkout.session.completed', 'unpaid'],
      ['checkout.session.async_payment_failed', 'unpaid'],
      ['checkout.session.expired', 'unpaid'],
      ['checkout.session.completed', 'paid'],
      ['checkout.session.async_payment_succeeded', 'paid'],
    ] as const) {
      await expect(deliver(type, status), type).resolves.toBeUndefined()
    }
    const raised = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: `pi_deleted_${stamp}` } },
    })
    expect(raised.docs).toMatchObject([{ amount: 1800 }])
    expect(raised.docs[0]!.memo).toContain('which was deleted')
  })
})

describe('a payment refunded before it was recorded', () => {
  it('records the payment and the refund on the registration, once however often Stripe delivers it', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1657 })
    const priced = (await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    const payer = await createUser([])
    const registration = await register(payer, priced)
    const paymentIntent = `pi_early_refund_${stamp}`
    const charge = {
      amount: 1800,
      amount_captured: 1800,
      amount_refunded: 1800,
      created: 1_700_000_000,
      currency: 'usd',
      disputed: false,
      id: `ch_early_refund_${stamp}`,
      payment_intent: paymentIntent,
      payment_method_details: { type: 'card' },
      refunded: true,
      refunds: {
        data: [{ amount: 1800, status: 'succeeded' }],
        has_more: false,
      },
    }
    const stripe = {
      charges: { retrieve: async () => charge },
      disputes: { list: async () => ({ data: [] }) },
      // The refund that finds no booking asks which invoice it paid: none.
      invoicePayments: { list: async () => ({ data: [] }) },
      paymentIntents: {
        retrieve: async (id: string) => ({ id, latest_charge: charge }),
      },
    }
    // The refund's own event comes first and finds no payment.
    await REFUND_STRIPE_WEBHOOKS['charge.refunded']!({
      event: { created: 1_700_000_100, data: { object: charge } } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripe as never,
    })
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () => stripe as never
    try {
      for (let delivery = 0; delivery < 2; delivery += 1) {
        await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
          event: {
            data: {
              object: {
                amount_total: 1800,
                currency: 'usd',
                id: `cs_early_refund_${stamp}`,
                metadata: {
                  bookingCollection: 'registrations',
                  bookingId: String(registration.id),
                },
                mode: 'payment',
                payment_intent: paymentIntent,
                payment_status: 'paid',
              },
            },
            type: 'checkout.session.completed',
          } as never,
          req: await createPayloadRequest({ payload }),
          stripe: stripe as never,
        })
      }
    } finally {
      adapter.client = client
    }
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      amountPaid: 1800,
    })
    const raised = await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      where: { reference: { equals: paymentIntent } },
    })
    expect(raised.docs).toMatchObject([
      {
        amount: 1800,
        kind: 'refund',
        reverses: [
          { collection: 'registrations', doc: String(registration.id) },
        ],
      },
    ])
  })
})

describe('a dispute of a registration’s payment', () => {
  it('tells the staff of bookings once at each step, never the guest, and changes nothing on the registration', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1663 })
    const priced = (await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    const payer = await createUser([])
    const registration = await register(payer, priced)
    const paymentIntent = `pi_disputed_${stamp}`
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        payment: {
          entries: [
            {
              amount: 1800,
              method: 'card',
              reference: paymentIntent,
              source: 'processor',
            },
          ],
        },
      } as never,
      overrideAccess: true,
    })
    const before = await storedRegistration(registration.id)
    expect(before.payment?.status).toBe('paid')

    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-registration-dispute-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    await deliverQueuedMail(payload)
    mail.sink = sinkDir
    /** Delivers a dispute's event, Stripe holding it with `status`. */
    const dispute = async (type: string, status: string) => {
      const object = {
        amount: 1800,
        charge: `ch_${paymentIntent}`,
        currency: 'usd',
        evidence_details: { due_by: 1791734400 },
        id: `dp_${paymentIntent}`,
        payment_intent: paymentIntent,
        reason: 'fraudulent',
        status,
      }
      await REFUND_STRIPE_WEBHOOKS[`charge.dispute.${type}`]!({
        event: {
          created: 1790870400,
          data: { object },
          type: `charge.dispute.${type}`,
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: { disputes: { retrieve: async () => object } } as never,
      })
    }
    const subjects = async () =>
      (await mailTo(sinkDir, admin.email))
        .map((told) => told.subject)
        .filter((subject) => /disput/i.test(subject))
    try {
      await dispute('created', 'needs_response')
      // The same step delivered again tells nobody twice.
      await dispute('funds_withdrawn', 'needs_response')
      // The payments inbox holds the dispute, naming the registration.
      const raised = await payload.find({
        collection: 'incoming-payments',
        depth: 0,
        overrideAccess: true,
        where: { reference: { equals: paymentIntent } },
      })
      expect(raised.docs).toMatchObject([
        {
          reverses: [
            { collection: 'registrations', doc: String(registration.id) },
          ],
        },
      ])
      expect(await subjects()).toEqual([
        `Payment disputed: Int Member, ${priced.title}`,
      ])
      const [opened] = (await mailTo(sinkDir, admin.email)).filter((told) =>
        told.subject.startsWith('Payment disputed'),
      )
      expect(opened?.text).toMatch(/disputed \$18\.00 of the \$18\.00 paid/)
      expect(opened?.text).toMatch(/does not cancel it/)
      expect(opened?.text).toMatch(/payments inbox/)

      await dispute('closed', 'lost')
      // A lost dispute can still be won later, when the bank reverses it.
      await dispute('funds_reinstated', 'won')
      expect(await subjects()).toEqual([
        `Payment disputed: Int Member, ${priced.title}`,
        `Dispute lost: Int Member, ${priced.title}`,
        `Dispute won: Int Member, ${priced.title}`,
      ])
      expect(
        (await mailTo(sinkDir, payer.email)).filter((told) =>
          /disput/i.test(`${told.subject} ${told.text}`),
        ),
      ).toEqual([])
    } finally {
      mail.sink = previousSink
    }
    // Nothing is stored on the registration for a dispute.
    const after = await storedRegistration(registration.id)
    expect(after.status).toBe(before.status)
    expect(after.payment?.status).toBe('paid')
  })
})

describe('a page paid in another currency than its booking', () => {
  it('records nothing on the booking and raises the money in the payments inbox, saying why', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1660 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        payment: { checkoutId: 'cs_foreign_1' },
      } as never,
      overrideAccess: true,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 1800,
            currency: 'eur',
            customer: 'cus_foreign',
            id: 'cs_foreign_1',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: String(registration.id),
            },
            mode: 'payment',
            payment_intent: 'pi_foreign_1',
            payment_status: 'paid',
          },
        },
        type: 'checkout.session.completed',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('card') as never,
    })
    const after = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.status).toBe('confirmed')
    expect(after.payment?.amountPaid ?? 0).toBe(0)
    const raised = await payload.find({
      collection: 'incoming-payments',
      where: { reference: { equals: 'pi_foreign_1' } },
      depth: 0,
      overrideAccess: true,
    })
    expect(raised.totalDocs).toBe(1)
    expect(raised.docs[0]).toMatchObject({ amount: 1800 })
    expect(raised.docs[0]!.memo).toContain('in EUR, though it is owed in USD')
  })
})

describe('a page priced before the registration was discounted', () => {
  it('is reopened only at what is owed now, and when paid anyway the rest is raised in the payments inbox', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1655 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-party',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    // A processor that keeps its pages, and says which page the booking
    // held when one was closed.
    type Page = {
      amount_total: number
      id: string
      status: string
      url: string
    }
    type Line = { price_data: { unit_amount: number } }
    const pages = new Map<string, Page>()
    const closed: { held: unknown; id: string }[] = []
    let registrationId: number | string = ''
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async (params: { line_items: Line[] }) => {
                  const id = `cs_stale_${stamp}_${pages.size + 1}`
                  const page = {
                    amount_total: params.line_items.reduce(
                      (sum, line) => sum + line.price_data.unit_amount,
                      0,
                    ),
                    id,
                    status: 'open',
                    url: `https://checkout.test/${id}`,
                  }
                  pages.set(id, page)
                  return page
                },
                expire: async (id: string) => {
                  closed.push({
                    held: (await storedRegistration(registrationId)).payment
                      ?.checkoutId,
                    id,
                  })
                  pages.get(id)!.status = 'expired'
                  return pages.get(id)
                },
                retrieve: async (id: string) => pages.get(id),
              },
            },
            customers: { create: async () => ({ id: `cus_stale_${stamp}` }) },
          }) as never,
      },
    ]
    const stale = `cs_stale_${stamp}_1`
    try {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: priced.id,
          party: [],
          sessionIds: sessionIds(priced),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      registrationId = placed.body.id
      // Asked again at the same price, the same page.
      const again = await call(registrationCheckoutEndpoint, {
        body: {},
        routeParams: { id: String(registrationId) },
        user: member,
      })
      expect(again.body.url).toBe(`https://checkout.test/${stale}`)

      // Staff take 400 off: the old page is closed once the new one is held.
      await payload.update({
        collection: 'registrations',
        id: registrationId,
        data: { payment: { amountAgreed: 600 } } as never,
        overrideAccess: true,
      })
      const discounted = await call(registrationCheckoutEndpoint, {
        body: {},
        routeParams: { id: String(registrationId) },
        user: member,
      })
      const fresh = `cs_stale_${stamp}_2`
      expect(discounted.body.url).toBe(`https://checkout.test/${fresh}`)
      expect(pages.get(fresh)?.amount_total).toBe(600)
      expect(closed).toEqual([{ held: fresh, id: stale }])
    } finally {
      options.processors = adapters
    }

    // The old page was paid before it closed: the registration takes what
    // it owes, and the rest waits in the inbox, once however often told.
    for (let delivery = 0; delivery < 2; delivery++) {
      await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 1000,
              currency: 'usd',
              customer: `cus_stale_${stamp}`,
              id: stale,
              metadata: {
                bookingCollection: 'registrations',
                bookingId: String(registrationId),
              },
              mode: 'payment',
              payment_intent: `pi_stale_${stamp}`,
              payment_status: 'paid',
            },
          },
          type: 'checkout.session.completed',
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
    }
    expect((await storedRegistration(registrationId)).payment).toMatchObject({
      amountAgreed: 600,
      amountPaid: 600,
      status: 'paid',
    })
    const raised = await payload.find({
      collection: 'incoming-payments',
      where: { reference: { equals: `pi_stale_${stamp}` } },
      depth: 0,
      overrideAccess: true,
    })
    expect(raised.docs).toMatchObject([{ amount: 400 }])
  })
})

describe('a page paid whose event from Stripe has not arrived yet', () => {
  type Page = {
    amount_total: number
    id: string
    payment_intent?: { id: string; status: string } | null
    payment_status?: string
    status: string
    url: null | string
  }
  type Line = { price_data: { unit_amount: number } }

  /** A paid-now event at `amount`, by party or by person, that invites a donation. */
  const pricedEvent = async (
    startInHours: number,
    unit: 'per-party' | 'per-person',
  ) => {
    const event = await createEvent({ capacity: 9, startInHours })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 4000,
          currency: 'usd',
          invitesDonation: true,
          mode: 'fixed',
          settlement: 'now',
          unit,
        },
      } as never,
      overrideAccess: true,
    })
    return payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
  }

  /**
   * Stripe as the site's client: it keeps the pages it makes, and a test
   * marks one paid as Stripe would before its event is delivered.
   */
  const withStripe = async (
    name: string,
    work: (pages: Map<string, Page>) => Promise<void>,
  ) => {
    const pages = new Map<string, Page>()
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async (params: { line_items: Line[] }) => {
                  const id = `cs_${name}_${stamp}_${pages.size + 1}`
                  const page = {
                    amount_total: params.line_items.reduce(
                      (sum, line) => sum + line.price_data.unit_amount,
                      0,
                    ),
                    id,
                    status: 'open',
                    url: `https://checkout.test/${id}`,
                  }
                  pages.set(id, page)
                  return page
                },
                expire: async (id: string) => {
                  if (pages.get(id)?.status !== 'open') {
                    throw new Error('Only an open page can be expired.')
                  }
                  pages.get(id)!.status = 'expired'
                  return pages.get(id)
                },
                retrieve: async (id: string) => pages.get(id),
              },
            },
            customers: { create: async () => ({ id: `cus_${name}_${stamp}` }) },
            paymentIntents: {
              retrieve: async (id: string) => ({
                id,
                latest_charge: { amount_refunded: 0, disputed: false },
              }),
            },
          }) as never,
      },
    ]
    try {
      await work(pages)
    } finally {
      options.processors = adapters
    }
  }

  /** The page as Stripe reads it once the guest has paid on it. */
  const payOn = (
    page: Page,
    intent: string,
    { paid = true, intentStatus = 'succeeded' } = {},
  ) => {
    page.status = 'complete'
    page.payment_status = paid ? 'paid' : 'unpaid'
    page.payment_intent = { id: intent, status: intentStatus }
    page.url = null
  }

  it('refuses a new page while the stored page is complete and unrecorded', async () => {
    const event = await pricedEvent(1675, 'per-party')
    const member = await createUser([])
    await withStripe('late', async (pages) => {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          donation: 1500,
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      const first = `cs_late_${stamp}_1`
      expect(pages.get(first)?.amount_total).toBe(5500)

      // Paid at Stripe; its event is late, so the booking still reads due.
      payOn(pages.get(first)!, `pi_late_${stamp}`)
      const stale = await storedRegistration(placed.body.id)
      expect(stale.payment?.status).toBe('due')
      const again = await call(registrationCheckoutEndpoint, {
        body: {},
        routeParams: { id: String(placed.body.id) },
        user: member,
      })
      expect(again.status).toBe(409)
      expect(again.refusal?.key).toBe('reservation.refusals.paymentProcessing')
      expect(pages.size).toBe(1)

      // The event arrives: the price is recorded, the donation paid once,
      // and nothing is over for the inbox.
      await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 5500,
              currency: 'usd',
              customer: `cus_late_${stamp}`,
              id: first,
              metadata: {
                bookingCollection: 'registrations',
                bookingId: String(placed.body.id),
                donationAmount: '1500',
              },
              mode: 'payment',
              payment_intent: `pi_late_${stamp}`,
              payment_status: 'paid',
            },
          },
          type: 'checkout.session.completed',
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      })
      expect((await storedRegistration(placed.body.id)).payment).toMatchObject({
        amountPaid: 4000,
        donationPaid: true,
        status: 'paid',
      })
      const over = await payload.find({
        collection: 'incoming-payments',
        depth: 0,
        overrideAccess: true,
        where: { reference: { equals: `pi_late_${stamp}` } },
      })
      expect(over.totalDocs).toBe(0)

      // A caller that read the booking before the event was recorded is
      // refused too, rather than paid for again.
      await expect(
        createBookingCheckout({
          booking: stale,
          collection: 'registrations',
          locale: 'en',
          req: await createPayloadRequest({ payload, user: member as never }),
          title: event.title,
          user: member as never,
        }),
      ).rejects.toMatchObject({ status: 409 })
      expect(pages.size).toBe(1)
    })
  })

  it('waits for a debit in flight on the stored page, and opens a new page once it is returned', async () => {
    const event = await pricedEvent(1680, 'per-party')
    const member = await createUser([])
    await withStripe('debit', async (pages) => {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      const first = pages.get(`cs_debit_${stamp}_1`)!
      const pay = () =>
        call(registrationCheckoutEndpoint, {
          body: {},
          routeParams: { id: String(placed.body.id) },
          user: member,
        })

      // Completed with a debit that has not cleared, before Stripe says so.
      payOn(first, `pi_debit_late_${stamp}`, {
        intentStatus: 'processing',
        paid: false,
      })
      const waiting = await pay()
      expect(waiting.status).toBe(409)
      expect(waiting.refusal?.key).toBe(
        'reservation.refusals.paymentProcessing',
      )
      expect(pages.size).toBe(1)

      // The debit came back: nothing will be recorded from that page, so
      // the guest pays on a new one.
      first.payment_intent!.status = 'requires_payment_method'
      const retried = await pay()
      expect(retried.status).toBe(200)
      expect(retried.body.url).toBe(`https://checkout.test/cs_debit_${stamp}_2`)
    })
  })

  it('refuses a change that moves the price while the stored page is paid and unrecorded', async () => {
    const event = await pricedEvent(1685, 'per-person')
    const member = await createUser([])
    await withStripe('grow', async (pages) => {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      const first = `cs_grow_${stamp}_1`
      payOn(pages.get(first)!, `pi_grow_${stamp}`)

      const grown = await call(changeRegistrationEndpoint, {
        body: { party: party(1) },
        routeParams: { id: String(placed.body.id) },
        user: member,
      })
      expect(grown.status).toBe(409)
      expect(grown.refusal?.key).toBe('reservation.refusals.paymentProcessing')
      expect((await storedRegistration(placed.body.id)).payment).toMatchObject({
        amountAgreed: 4000,
        checkoutId: first,
      })
      expect(pages.size).toBe(1)
    })
  })

  it('saves a change that keeps the price, and opens no page beside the paid one', async () => {
    const event = await pricedEvent(1690, 'per-party')
    const member = await createUser([])
    await withStripe('same', async (pages) => {
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          party: [],
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      payOn(pages.get(`cs_same_${stamp}_1`)!, `pi_same_${stamp}`)

      const changed = await call(changeRegistrationEndpoint, {
        body: { party: party(1) },
        routeParams: { id: String(placed.body.id) },
        user: member,
      })
      expect(changed.status).toBe(200)
      expect(changed.body.checkoutUrl).toBeNull()
      expect((await storedRegistration(placed.body.id)).party).toHaveLength(1)
      expect(pages.size).toBe(1)
    })
  })
})

describe('a waitlisted registration changed to fit, on an event that asks for staff confirmation', () => {
  it('waits for staff rather than confirming itself', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 2850 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          requiresStaffConfirmation: true,
          settlement: 'on-arrival',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const vouched = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    const waiting = await register(member, vouched, { size: 2 })
    expect(waiting.status).toBe('waitlisted')
    const changed = await call(changeRegistrationEndpoint, {
      body: { party: [] },
      routeParams: { id: String(waiting.id) },
      user: member,
    })
    expect(changed.status).toBe(200)
    expect(changed.body.status).toBe('pending')
  })
})

describe('a registration paid by a method that settles later', () => {
  it('owes until the debit clears, then records what paid; a returned debit frees the seat', async () => {
    const event = await createEvent({ capacity: 1, startInHours: 1600 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { payment: { checkoutId: 'cs_debit_1' } } as never,
      overrideAccess: true,
    })
    const session = (type: string, overrides: Record<string, unknown>) => ({
      data: {
        object: {
          amount_total: 1800,
          customer: `cus_debit_${payer.id}`,
          id: 'cs_debit_1',
          metadata: {
            bookingCollection: 'registrations',
            bookingId: String(registration.id),
          },
          mode: 'payment',
          payment_intent: 'pi_debit_1',
          ...overrides,
        },
      },
      type,
    })
    const stripe = stripeThatPaidWith('us_bank_account') as never
    const read = async () =>
      payload.findByID({
        collection: 'registrations',
        id: registration.id,
        depth: 0,
        overrideAccess: true,
      })

    // The session completes unpaid: the debit is in flight, the guest
    // keeps the seat, and nobody is asked for the money again until Stripe
    // says: not the guest's Pay now, not the desk.
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: session('checkout.session.completed', {
        payment_status: 'unpaid',
      }) as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect((await read()).payment).toMatchObject({
      amountPaid: 0,
      status: 'processing',
      processingPaymentId: 'pi_debit_1',
    })
    const payAgain = await call(registrationCheckoutEndpoint, {
      body: {},
      routeParams: { id: String(registration.id) },
      user: payer,
    })
    expect(payAgain.status).toBe(409)
    expect(payAgain.refusal?.key).toBe('reservation.refusals.paymentProcessing')
    const desk = await createUser(['reservation:check-in'])
    const atTheDesk = await call(checkInPaymentEndpoint, {
      body: { amount: 1800, method: 'cash' },
      routeParams: { id: String(registration.id) },
      user: desk,
    })
    expect(atTheDesk.status).toBe(409)
    expect(atTheDesk.refusal?.key).toBe(
      'reservation.refusals.paymentProcessing',
    )

    // The debit clears: recorded as a bank transfer, by the charge, and
    // the mark comes off.
    await RESERVATION_STRIPE_WEBHOOKS[
      'checkout.session.async_payment_succeeded'
    ]!({
      event: session('checkout.session.async_payment_succeeded', {
        payment_status: 'paid',
      }) as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect((await read()).payment).toMatchObject({
      amountPaid: 1800,
      entries: [
        {
          amount: 1800,
          method: 'bank-transfer',
          processorMethod: 'us_bank_account',
          reference: 'pi_debit_1',
          source: 'processor',
        },
      ],
      status: 'paid',
      processingPaymentId: null,
    })

    // A returned debit on a registration that never paid frees its seat.
    const second = await createEvent({ capacity: 1, startInHours: 1700 })
    await payload.update({
      collection: 'events',
      id: second.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const secondPriced = await payload.findByID({
      collection: 'events',
      id: second.id,
      depth: 0,
      overrideAccess: true,
    })
    const other = await placeRegistration({
      customerId: payer.id,
      event: secondPriced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(secondPriced),
      waiverAccepted: true,
    })
    const otherSession = (type: string) =>
      session(type, {
        id: 'cs_debit_2',
        metadata: {
          bookingCollection: 'registrations',
          bookingId: String(other.id),
        },
        payment_intent: 'pi_debit_2',
        payment_status: 'unpaid',
      }) as never
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: otherSession('checkout.session.completed'),
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect((await storedRegistration(other.id)).payment?.status).toBe(
      'processing',
    )
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.async_payment_failed']!(
      {
        event: otherSession('checkout.session.async_payment_failed'),
        req: await createPayloadRequest({ payload }),
        stripe,
      },
    )
    expect(await storedRegistration(other.id)).toMatchObject({
      payment: { status: 'due', processingPaymentId: null },
      status: 'cancelled',
    })
  })

  it('keeps the money a desk takes while a card payment lands on the same registration', async () => {
    const event = await createEvent({ capacity: 1, startInHours: 1660 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    const desk = await createUser(['reservation:check-in'])

    // The webhook and the desk each write the whole ledger back; under the
    // booking's lock the second waits for the first, and neither entry is
    // lost.
    const [, taken] = await Promise.all([
      RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
        event: {
          data: {
            object: {
              amount_total: 1000,
              customer: 'cus_card',
              id: 'cs_card_race',
              metadata: {
                bookingCollection: 'registrations',
                bookingId: String(registration.id),
              },
              mode: 'payment',
              payment_intent: 'pi_card_race',
              payment_status: 'paid',
            },
          },
          type: 'checkout.session.completed',
        } as never,
        req: await createPayloadRequest({ payload }),
        stripe: stripeThatPaidWith('card') as never,
      }),
      call(checkInPaymentEndpoint, {
        body: { amount: 800, method: 'cash' },
        routeParams: { id: String(registration.id) },
        user: desk,
      }),
    ])
    expect(taken.status).toBe(200)
    const after = await storedRegistration(registration.id)
    expect(after.payment?.amountPaid).toBe(1800)
    expect(after.payment?.entries?.map((entry) => entry.source).sort()).toEqual(
      ['processor', 'staff'],
    )
  })

  it('keeps the price a debit in flight was taken against', async () => {
    const event = await createEvent({ capacity: 4, startInHours: 1665 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 900, mode: 'fixed', unit: 'per-person' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 900,
            customer: `cus_debit_${payer.id}`,
            id: 'cs_debit_requote',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: String(registration.id),
            },
            mode: 'payment',
            payment_intent: 'pi_debit_requote',
            payment_status: 'unpaid',
          },
        },
        type: 'checkout.session.completed',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('us_bank_account') as never,
    })
    const grown = await call(changeRegistrationEndpoint, {
      body: { party: party(1) },
      routeParams: { id: String(registration.id) },
      user: payer,
    })
    expect(grown.status).toBe(409)
    expect(grown.refusal?.key).toBe('reservation.refusals.paymentProcessing')
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      amountAgreed: 900,
      status: 'processing',
    })
  })

  it('marks nothing on a registration cancelled before its completion arrives', async () => {
    const event = await createEvent({ capacity: 1, startInHours: 1670 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'cancelled' },
      overrideAccess: true,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 1800,
            customer: `cus_debit_${payer.id}`,
            id: 'cs_debit_late',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: String(registration.id),
            },
            mode: 'payment',
            payment_intent: 'pi_debit_late',
            payment_status: 'unpaid',
          },
        },
        type: 'checkout.session.completed',
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: stripeThatPaidWith('us_bank_account') as never,
    })
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      processingPaymentId: null,
    })
  })

  it('marks nothing when the completion arrives after the clearing it preceded', async () => {
    const event = await createEvent({ capacity: 1, startInHours: 1650 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: { amount: 1800, mode: 'fixed', unit: 'per-party' },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { payment: { checkoutId: 'cs_debit_3' } } as never,
      overrideAccess: true,
    })
    const session = (type: string, status: string) => ({
      data: {
        object: {
          amount_total: 1800,
          customer: `cus_debit_${payer.id}`,
          id: 'cs_debit_3',
          metadata: {
            bookingCollection: 'registrations',
            bookingId: String(registration.id),
          },
          mode: 'payment',
          payment_intent: 'pi_debit_3',
          payment_status: status,
        },
      },
      type,
    })
    const stripe = stripeThatPaidWith('us_bank_account') as never
    // Stripe promises no order: the clearing first, then the completion it
    // followed, delivered late after a failed first try.
    await RESERVATION_STRIPE_WEBHOOKS[
      'checkout.session.async_payment_succeeded'
    ]!({
      event: session(
        'checkout.session.async_payment_succeeded',
        'paid',
      ) as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
      event: session('checkout.session.completed', 'unpaid') as never,
      req: await createPayloadRequest({ payload }),
      stripe,
    })
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      amountPaid: 1800,
      status: 'paid',
      paymentId: 'pi_debit_3',
      processingPaymentId: null,
    })
  })

  it('tells a stay its debit came back, leaves it owing, and reminds it to pay online', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-debit-returned-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const member = await createUser([])
      const stayType = await payload.create({
        collection: 'stay-types',
        data: {
          active: true,
          duration: 60,
          name: `Debit bunk ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })
      const room = await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: locationId,
          name: `Debit dorm ${stamp}`,
          quantity: 1,
          services: [stayType.id],
        } as never,
        overrideAccess: true,
      })
      const stay = await payload.create({
        collection: 'reservations',
        context: { skipReservationHooks: true },
        data: {
          customer: member.id,
          endTime: getInstantInZone('2031-03-04', '11:00', 'UTC'),
          payment: {
            amountAgreed: 4000,
            currency: 'usd',
            settlement: 'now',
            checkoutId: 'cs_stay_debit',
          },
          resource: room.id,
          service: stayType.id,
          startTime: getInstantInZone('2031-03-01', '15:00', 'UTC'),
          status: 'confirmed',
          waiverAccepted: true,
        } as never,
        overrideAccess: true,
        user: admin as never,
      })
      const staySession = (type: string, status: string) => ({
        data: {
          object: {
            amount_total: 4000,
            customer: 'cus_stay_debit',
            id: 'cs_stay_debit',
            metadata: {
              bookingCollection: 'reservations',
              bookingId: String(stay.id),
            },
            mode: 'payment',
            payment_intent: 'pi_stay_debit',
            payment_status: status,
          },
        },
        type,
      })
      const stripe = stripeThatPaidWith('us_bank_account') as never
      await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
        event: staySession('checkout.session.completed', 'unpaid') as never,
        req: await createPayloadRequest({ payload }),
        stripe,
      })
      const read = () =>
        payload.findByID({
          collection: 'reservations',
          id: stay.id,
          depth: 0,
          overrideAccess: true,
        })
      expect((await read()).payment?.status).toBe('processing')
      const before = (await mailTo(sinkDir, member.email)).length
      const remind = () =>
        remindPayment({
          collection: 'reservations',
          id: String(stay.id),
          links: {},
          payload,
        })
      // A debit in flight owes nothing yet, so there is nothing to remind.
      expect(await remind()).toBe('skipped')

      await RESERVATION_STRIPE_WEBHOOKS[
        'checkout.session.async_payment_failed'
      ]!({
        event: staySession(
          'checkout.session.async_payment_failed',
          'unpaid',
        ) as never,
        req: await createPayloadRequest({ payload }),
        stripe,
      })
      // The bed is kept and the money owed again; the guest is told why.
      expect(await read()).toMatchObject({
        payment: {
          amountPaid: 0,
          status: 'due',
          processingPaymentId: null,
        },
        status: 'confirmed',
      })
      const told = (await mailTo(sinkDir, member.email)).slice(before)
      expect(told.map((message) => message.subject)).toEqual([
        expect.stringMatching(/did not go through$/),
      ])
      expect(told[0]!.text).toContain('$40.00')

      // Owing again online, its reminder sends the guest to the account
      // page to pay, not to the instructions for paying on arrival.
      expect(await remind()).toBe('sent')
      const reminded = (await mailTo(sinkDir, member.email)).slice(before + 1)
      expect(reminded).toHaveLength(1)
      expect(reminded[0]!.subject).toContain('$40.00 to pay')
      expect(reminded[0]!.text).toContain(
        'You can pay again from your reservations page',
      )
      expect(await remind()).toBe('skipped')

      // Paying again, the page names a stay in the guest's language.
      const asked: {
        line_items: { price_data: { product_data: object } }[]
      }[] = []
      const options = getPaymentOptions(payload)
      const adapters = options.processors
      options.processors = [
        {
          ...adapters[0]!,
          client: () =>
            ({
              checkout: {
                sessions: {
                  create: async (params: (typeof asked)[number]) => {
                    asked.push(params)
                    return { id: `cs_stay_es_${stamp}`, url: 'https://x.test' }
                  },
                  retrieve: async () => ({ status: 'expired' }),
                },
              },
              customers: { create: async () => ({ id: `cus_stay_${stamp}` }) },
            }) as never,
        },
      ]
      try {
        const opened = await call(reservationCheckoutEndpoint, {
          body: { locale: 'es' },
          routeParams: { id: String(stay.id) },
          user: member,
        })
        expect(opened.status).toBe(200)
        expect(asked[0]!.line_items[0]!.price_data.product_data).toEqual({
          name: 'Estancia',
        })
      } finally {
        options.processors = adapters
      }
    } finally {
      mail.sink = previousSink
    }
  })
})

describe('a hosted registration', () => {
  it('holds a seat for a guest with no account, books their bed as a hosted stay, and is confirmed with one mail', async () => {
    const stayType = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Suite ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: locationId,
        name: `Guest suite ${stamp}`,
        quantity: 3,
        services: [stayType.id],
      } as never,
      overrideAccess: true,
    })
    const event = await createEvent({ capacity: 5, startInHours: 1800 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        lodging: {
          nights: 'fixed',
          offer: 'optional',
          stayTypes: [stayType.id],
        },
      } as never,
      overrideAccess: true,
    })
    const offering = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })

    const registration = await payload.create({
      collection: 'registrations',
      data: {
        event: offering.id,
        guest: {
          email: `performer-${stamp}@example.test`,
          honorific: 'Dr',
          locale: 'en',
          name: 'Performer',
        },
        lodging: {
          checkIn: offering.sessions![0]!.startTime,
          checkOut: offering.sessions![1]!.endTime,
          requested: true,
        },
        party: [],
        waiver: { accepted: true },
        sessions: offering.sessions!.map((session) => ({
          endTime: session.endTime,
          session: session.id,
          startTime: session.startTime,
        })),
        status: 'confirmed',
      } as never,
      depth: 0,
      user: admin as never,
      overrideAccess: true,
    })
    expect(registration.customer).toBeFalsy()
    expect(registration.bookedBy).toBe(admin.id)
    expect(registration.reservation).toBeTruthy()
    const held = await getHeldSeats({ event: offering, payload })
    expect([...held.values()]).toEqual([1, 1])

    const stayId =
      typeof registration.reservation === 'object'
        ? registration.reservation?.id
        : registration.reservation
    const stay = await payload.findByID({
      collection: 'reservations',
      id: stayId!,
      depth: 0,
      overrideAccess: true,
    })
    expect(stay.customer).toBeFalsy()
    expect(stay.guest?.name).toBe('Performer')
    expect(stay.bookedBy).toBe(admin.id)
    expect(stay.waiverAccepted).toBe(true)
    expect(stay.registration).toBe(registration.id)

    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          event: offering.id,
          party: [],
          sessions: registration.sessions,
          status: 'pending',
        } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/needs an occupant/)

    const member = await createUser([])
    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          customer: member.id,
          event: offering.id,
          guest: { name: 'Both' },
          party: [],
          sessions: registration.sessions,
          status: 'pending',
        } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/one occupant/)
  })

  it('is reminded once staff add the address it was made without', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 1900 })
    const registration = await payload.create({
      collection: 'registrations',
      data: {
        event: event.id,
        guest: { name: 'No Address', phone: '+13125550177' },
        party: [],
        sessions: [{ session: sessionIds(event)[0] }],
        status: 'confirmed',
        waiver: { accepted: true },
      } as never,
      depth: 0,
      overrideAccess: true,
      user: admin as never,
    })
    const where: Where = {
      and: [
        { taskSlug: { equals: 'reservationRemindRegistration' } },
        { 'input.id': { equals: String(registration.id) } },
      ],
    }
    const pending = async () =>
      (
        await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          overrideAccess: true,
          where,
        })
      ).totalDocs
    // The reminder's hour passes, and there is nobody to write to.
    await payload.delete({
      collection: 'payload-jobs',
      overrideAccess: true,
      where,
    })
    const update = (guest: Record<string, unknown>) =>
      payload.update({
        collection: 'registrations',
        data: { guest } as never,
        depth: 0,
        id: registration.id,
        overrideAccess: true,
        user: admin as never,
      })
    await update({ name: 'Still No Address', phone: '+13125550177' })
    expect(await pending()).toBe(0)
    const email = `late-address-${stamp}@example.test`
    await update({ email, name: 'An Address' })
    expect(await pending()).toBe(1)
  })
})

describe('a cancelled hosted registration', () => {
  it('tells its guest once, the stay with it, and staff once, not whoever cancelled it', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-hosted-cancel-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const colleague = await createUser(['reservation:administrator'])
      const stayType = await payload.create({
        collection: 'stay-types',
        data: {
          active: true,
          duration: 60,
          name: `Single ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })
      await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: locationId,
          name: `Single room ${stamp}`,
          quantity: 2,
          services: [stayType.id],
        } as never,
        overrideAccess: true,
      })
      const event = await createEvent({ capacity: 5, startInHours: 2600 })
      const offering = await payload.update({
        collection: 'events',
        id: event.id,
        data: {
          lodging: {
            nights: 'fixed',
            offer: 'optional',
            stayTypes: [stayType.id],
          },
        } as never,
        depth: 0,
        overrideAccess: true,
      })
      const guestEmail = `hosted-cancel-${stamp}@example.test`
      const registration = await payload.create({
        collection: 'registrations',
        data: {
          event: offering.id,
          guest: { email: guestEmail, locale: 'es', name: 'Visitor' },
          lodging: {
            checkIn: offering.sessions![0]!.startTime,
            checkOut: offering.sessions!.at(-1)!.endTime,
            requested: true,
          },
          party: [],
          waiver: { accepted: true },
          sessions: offering.sessions!.map((session) => ({
            endTime: session.endTime,
            session: session.id,
            startTime: session.startTime,
          })),
          status: 'confirmed',
        } as never,
        depth: 0,
        user: admin as never,
        overrideAccess: true,
      })
      expect(registration.reservation).toBeTruthy()
      // Money paid toward the bed, which the notice names.
      await payload.update({
        collection: 'reservations',
        id: getId(registration.reservation)!,
        context: { skipReservationHooks: true },
        data: {
          payment: {
            entries: [{ amount: 2000, method: 'zelle', reference: 'Z-20' }],
          },
        } as never,
        overrideAccess: true,
      })
      const before = (await mailTo(sinkDir, guestEmail)).length

      await payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { status: 'cancelled' } as never,
        user: admin as never,
        overrideAccess: true,
      })
      const stay = await payload.findByID({
        collection: 'reservations',
        id: (typeof registration.reservation === 'object'
          ? registration.reservation?.id
          : registration.reservation)!,
        depth: 0,
        overrideAccess: true,
      })
      expect(stay.status).toBe('cancelled')

      // One message for one act, in the guest's language.
      const told = (await mailTo(sinkDir, guestEmail)).slice(before)
      expect(told).toHaveLength(1)
      expect(told[0]!.subject).toContain(event.title)
      expect(told[0]!.text).toContain('Nuestro personal')
      expect(told[0]!.text).toContain('Su estancia se canceló')

      // Besides the review request for the stay: one notice, for both.
      const notices = (await mailTo(sinkDir, colleague.email)).filter(
        (notice) => /canceled/i.test(notice.subject),
      )
      expect(notices).toHaveLength(1)
      expect(notices[0]!.subject).toMatch(/^Registration canceled/)
      expect(notices[0]!.text).toContain('was canceled with it')
      expect(notices[0]!.text).toContain('$20.00')
      expect(
        (await mailTo(sinkDir, admin.email)).filter((notice) =>
          notice.subject.includes(event.title),
        ),
      ).toHaveLength(0)
    } finally {
      mail.sink = previousSink
    }
  })
})

describe('an event called off', () => {
  it('takes no walk-in and no registration made in the admin once it is called off', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 1405 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { cancelled: true } as never,
      overrideAccess: true,
      user: admin as never,
    })
    const walkedIn = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        guest: { name: 'Late Comer' },
        party: [],
        sessionIds: sessionIds(event),
      },
      user: await createUser(['reservation:check-in']),
    })
    expect(walkedIn.status).toBe(400)
    expect(walkedIn.refusal?.key).toBe('reservation.refusals.eventNotOpen')
    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          customer: (await createUser([])).id,
          event: event.id,
          sessions: [{ session: sessionIds(event)[0] }],
          status: 'confirmed',
        } as never,
        overrideAccess: true,
        user: admin as never,
      }),
    ).rejects.toThrow(/not open/)
  })

  it('cancels what holds or waits for a place, tells each guest, lets no one in, and keeps who came', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-called-off-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const colleague = await createUser(['reservation:administrator'])
      const desk = await createUser(['reservation:check-in'])
      const event = await createEvent({ capacity: 2, startInHours: 1400 })
      const [holder, came, waiting] = await Promise.all([
        createUser([]),
        createUser([]),
        createUser([]),
      ])
      const held = await register(holder, event)
      const attended = await register(came, event)
      const queued = await register(waiting, event)
      expect([held.status, attended.status, queued.status]).toEqual([
        'confirmed',
        'confirmed',
        'waitlisted',
      ])
      await checkInAttendees({
        attendeeIds: [REGISTRANT],
        id: attended.id,
        req: await createPayloadRequest({ user: desk as never, payload }),
        sessionId: sessionIds(event)[0]!,
      })

      await payload.update({
        collection: 'events',
        id: event.id,
        data: { cancelled: true } as never,
        overrideAccess: true,
        user: admin as never,
      })
      const statusOf = async (id: number | string) =>
        (
          await payload.findByID({
            collection: 'registrations',
            id,
            depth: 0,
            overrideAccess: true,
          })
        ).status
      // The save commits at once; the cancellations are the job's.
      expect(await statusOf(held.id)).toBe('confirmed')
      const { docs: jobs } = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        overrideAccess: true,
        where: {
          and: [
            { taskSlug: { equals: CANCEL_WITH_EVENT_TASK } },
            { 'input.event': { equals: String(event.id) } },
          ],
        },
      })
      expect(jobs).toHaveLength(1)
      await payload.jobs.runByID({ id: jobs[0]!.id, overrideAccess: true })
      expect(await statusOf(held.id)).toBe('cancelled')
      expect(await statusOf(queued.id)).toBe('cancelled')
      expect(await statusOf(attended.id)).toBe('attended')

      // Each guest is told the event is off; the waiting one is never told
      // they are in.
      for (const guest of [holder, waiting]) {
        const told = await mailTo(sinkDir, guest.email)
        expect(told.at(-1)!.subject).toBe(`${event.title} is canceled`)
        expect(told.at(-1)!.text).toContain('will not take place')
        expect(told.some((m) => /liberado|opened up/i.test(m.subject))).toBe(
          false,
        )
      }
      // Staff called it off; they are not told once per registration.
      expect(
        (await mailTo(sinkDir, colleague.email)).filter((notice) =>
          notice.subject.startsWith('Registration canceled'),
        ),
      ).toHaveLength(0)
      expect(
        await remindRegistration({ id: String(held.id), links: {}, payload }),
      ).toBe('skipped')

      // Called off, it keeps its registrations, and a delete says so.
      await expect(
        payload.delete({
          collection: 'events',
          id: event.id,
          overrideAccess: true,
        }),
      ).rejects.toMatchObject({
        message: expect.stringMatching(/registrations \(3\)/),
        status: 409,
      })

      // Restoring the event restores no registration.
      await payload.update({
        collection: 'events',
        id: event.id,
        data: { cancelled: false } as never,
        overrideAccess: true,
        user: admin as never,
      })
      expect(await statusOf(held.id)).toBe('cancelled')
    } finally {
      mail.sink = previousSink
    }
  })

  it('cancels the rest when one registration will not, and leaves that one for the retry', async () => {
    const event = await createEvent({ capacity: 3, startInHours: 1460 })
    const stuck = await register(await createUser([]), event)
    const other = await register(await createUser([]), event)
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { cancelled: true } as never,
      overrideAccess: true,
      user: admin as never,
    })
    const req = await createPayloadRequest({ payload })
    const run = () =>
      (cancelWithEventTask.handler as (args: never) => Promise<unknown>)({
        input: { event: String(event.id) },
        req,
      } as never)
    const statusOf = async (id: number | string) =>
      (
        await payload.findByID({
          collection: 'registrations',
          id,
          depth: 0,
          overrideAccess: true,
        })
      ).status
    const write = payload.update.bind(payload)
    const refusing = vi.spyOn(payload, 'update').mockImplementation(((args: {
      collection: string
      id?: unknown
    }) => {
      if (
        args.collection === 'registrations' &&
        String(args.id) === String(stuck.id)
      )
        throw new Error('a hook refused it')
      return write(args as never)
    }) as never)
    try {
      await expect(run()).rejects.toThrow(/still open/)
    } finally {
      refusing.mockRestore()
    }
    expect(await statusOf(stuck.id)).toBe('confirmed')
    expect(await statusOf(other.id)).toBe('cancelled')

    expect(await run()).toEqual({ output: { cancelled: 1 } })
    expect(await statusOf(stuck.id)).toBe('cancelled')
  })

  it('carries on in a new job past its time budget', async () => {
    const event = await createEvent({ capacity: 2, startInHours: 1450 })
    const held = await register(await createUser([]), event)
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { cancelled: true } as never,
      overrideAccess: true,
      user: admin as never,
    })
    const req = await createPayloadRequest({ payload })
    // Each reading of the clock a budget's worth later than the last.
    let now = Date.now()
    const clock = vi
      .spyOn(Date, 'now')
      .mockImplementation(() => (now += 46_000))
    try {
      expect(
        await (cancelWithEventTask.handler as (args: never) => unknown)({
          input: { event: String(event.id) },
          req,
        } as never),
      ).toEqual({ output: { cancelled: 0 } })
    } finally {
      clock.mockRestore()
    }
    const { docs: pending } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      sort: '-createdAt',
      where: {
        and: [
          { taskSlug: { equals: CANCEL_WITH_EVENT_TASK } },
          { 'input.event': { equals: String(event.id) } },
          { completedAt: { exists: false } },
        ],
      },
    })
    expect(pending.length).toBeGreaterThan(0)
    await payload.jobs.runByID({ id: pending[0]!.id, overrideAccess: true })
    expect(
      (
        await payload.findByID({
          collection: 'registrations',
          id: held.id,
          depth: 0,
          overrideAccess: true,
        })
      ).status,
    ).toBe('cancelled')
  })
})

/**
 * The messages the mail sink holds for one address, oldest first, once
 * the mail the writes queued has been sent, as the run after each
 * response sends it.
 */
/** Whether `work` settles within `ms`: a write waiting on a row lock does not. */
const settlesWithin = (work: Promise<unknown>, ms: number) =>
  Promise.race([
    work.then(
      () => true,
      () => true,
    ),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ])

/**
 * Runs `work` while every read of the key-value store's collection takes a
 * fifth of a second more, so requests made at once overlap on any machine,
 * and gives up after `ms`: requests that wait on each other for good are
 * answered by nothing.
 */
const slowKvReads = async <T>(
  work: () => Promise<T>,
  ms = 30_000,
): Promise<T | 'no answer'> => {
  const db = payload.db as { findOne: (args: never) => Promise<unknown> }
  const read = db.findOne
  const kvSlug = (payload.kv as unknown as { collectionSlug: string })
    .collectionSlug
  db.findOne = async (args) => {
    const value = await read.call(db, args)
    if ((args as { collection: string }).collection === kvSlug) {
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    return value
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work(),
      new Promise<'no answer'>((resolve) => {
        timer = setTimeout(() => resolve('no answer'), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
    db.findOne = read
  }
}

const mailTo = async (dir: string, to: string) => {
  await deliverQueuedMail(payload)
  return readdirSync(dir)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')))
    .filter((mail: { to: string }) => mail.to === to) as {
    html: string
    subject: string
    text: string
  }[]
}

describe('the waiver, the ticket and the messages', () => {
  it('refuses moving a registered event that asked no waiver to a location that asks one', async () => {
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        attendance: 'any-sessions',
        location: locationId,
        sessions: [
          {
            capacity: 5,
            endTime: new Date(Date.now() + 902 * HOUR).toISOString(),
            startTime: new Date(Date.now() + 900 * HOUR).toISOString(),
          },
        ],
        slug: `no-terms-${stamp}`,
        title: `No terms ${stamp}`,
        waiver: null,
      } as never,
      overrideAccess: true,
    })) as Event
    await register(await createUser([]), event)
    const strict = await payload.create({
      collection: 'locations',
      data: {
        name: `Strict Hall ${stamp}`,
        slug: `strict-hall-${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'events',
        data: { location: strict.id } as never,
        id: event.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/without a waiver/)
  })

  it("refuses a member's own registration until both their names are on file", async () => {
    const event = await createEvent({ capacity: 5 })
    const nameless = (await payload.create({
      collection: 'users',
      data: {
        email: `nameless-${stamp}-${crypto.randomUUID()}@example.test`,
        givenName: 'Only',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as User
    const refused = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: nameless,
    })
    expect(refused.status).toBe(400)
    expect(refused.refusal?.key).toBe('reservation.refusals.namesNeeded')

    await payload.update({
      collection: 'users',
      id: nameless.id,
      data: { familyName: 'Named' } as never,
      overrideAccess: true,
    })
    const placed = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: (await payload.findByID({
        collection: 'users',
        id: nameless.id,
        overrideAccess: true,
      })) as User,
    })
    expect(placed.status).toBe(201)
  })

  it('asks no waiver where none is named, and cannot take one once anyone has registered', async () => {
    const free = await createEvent({ capacity: 5 })
    await payload.update({
      collection: 'events',
      id: free.id,
      data: { waiver: null } as never,
      overrideAccess: true,
    })
    const member = await createUser([])
    const req = await createPayloadRequest({ user: member as never, payload })
    const registration = await placeRegistration({
      customerId: member.id,
      event: (await payload.findByID({
        collection: 'events',
        id: free.id,
        depth: 0,
        overrideAccess: true,
      })) as Event,
      party: [],
      req,
      sessionIds: sessionIds(free),
      waiverAccepted: false,
    })
    expect(registration.status).toBe('confirmed')
    expect(registration.waiver?.accepted).toBe(false)
    expect(registration.waiver?.acceptedAt ?? null).toBeNull()

    // Registered without one, the event cannot take a waiver now.
    await expect(
      payload.update({
        collection: 'events',
        id: free.id,
        data: { waiver: waiverId } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/without a waiver/)

    // A priced event may name none too, and asks none.
    const priced = await createEvent({ capacity: 5 })
    const unwaived = await payload.update({
      collection: 'events',
      id: priced.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'on-arrival',
          unit: 'per-person',
        },
        waiver: null,
      } as never,
      overrideAccess: true,
    })
    expect(unwaived.askedWaiver ?? null).toBeNull()
    // One set to ask names its waiver, or its location does.
    await expect(
      payload.update({
        collection: 'events',
        id: priced.id,
        data: { waiverRule: 'ask' } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/Waiver/)
  })

  it("asks its location's waiver where it names none, and none where either says so", async () => {
    const houseWaiver = await createWaiver()
    const place = await payload.create({
      collection: 'locations',
      data: {
        name: `Waivered ${stamp}`,
        slug: `waivered-${stamp}`,
        waiver: houseWaiver,
      } as never,
      overrideAccess: true,
    })
    const asked = async (id: number | string) =>
      getId(
        (
          await payload.findByID({
            collection: 'events',
            depth: 0,
            id,
            overrideAccess: true,
          })
        ).askedWaiver,
      ) ?? null

    // Naming none, the event asks its location's, and its own outranks it.
    const event = await createEvent({ capacity: 5, location: place.id })
    await payload.update({
      collection: 'events',
      data: { waiver: null } as never,
      id: event.id,
      overrideAccess: true,
    })
    expect(await asked(event.id)).toBe(houseWaiver)
    await payload.update({
      collection: 'events',
      data: { waiver: waiverId } as never,
      id: event.id,
      overrideAccess: true,
    })
    expect(await asked(event.id)).toBe(waiverId)

    // The location set to ask none asks none of an event that says nothing,
    // and an event set to ask outranks it.
    await payload.update({
      collection: 'locations',
      data: { waiverRule: 'none' } as never,
      id: place.id,
      overrideAccess: true,
    })
    expect(await asked(event.id)).toBeNull()
    await payload.update({
      collection: 'events',
      data: { waiverRule: 'ask' } as never,
      id: event.id,
      overrideAccess: true,
    })
    expect(await asked(event.id)).toBe(waiverId)

    // An event set to ask none is registered without one.
    const member = await createUser([])
    await payload.update({
      collection: 'events',
      data: { waiverRule: 'none' } as never,
      id: event.id,
      overrideAccess: true,
    })
    const registration = await placeRegistration({
      customerId: member.id,
      event: (await payload.findByID({
        collection: 'events',
        depth: 0,
        id: event.id,
        overrideAccess: true,
      })) as Event,
      party: [],
      req: await createPayloadRequest({ payload, user: member as never }),
      sessionIds: sessionIds(event),
      waiverAccepted: false,
    })
    expect(registration.waiver?.accepted).toBe(false)
  })

  it('refuses a registration without the waiver, freezes the wording on the first, and locks the event to it', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2000 })
    const member = await createUser([])
    const req = await createPayloadRequest({ user: member as never, payload })

    await expect(
      placeRegistration({
        customerId: member.id,
        event,
        party: [],
        req,
        sessionIds: sessionIds(event),
        waiverAccepted: false,
      }),
    ).rejects.toThrow(/waiver must be accepted/)
    const refused = await call(requestRegistrationEndpoint, {
      body: { eventId: event.id, sessionIds: sessionIds(event) },
      user: member,
    })
    expect(refused.status).toBe(400)

    const registration = await register(member, event)
    expect(registration.waiver?.accepted).toBe(true)
    expect(registration.waiver?.acceptedAt).toBeTruthy()
    expect(
      typeof registration.waiver?.acceptedBy === 'object'
        ? registration.waiver.acceptedBy?.id
        : registration.waiver?.acceptedBy,
    ).toBe(member.id)
    expect(registration.waiver?.locale).toBe('en')
    expect(registration.waiver?.hash).toMatch(/^[0-9a-f]{64}$/)

    const snapshots = await payload.find({
      collection: 'waiver-snapshots',
      depth: 0,
      where: { event: { equals: event.id } },
      overrideAccess: true,
    })
    expect(snapshots.docs).toHaveLength(1)
    const snapshot = snapshots.docs[0]!
    expect(snapshot.hash).toBe(registration.waiver?.hash)
    expect(snapshot.version).toBe('1.0')
    expect((snapshot.content as { en: { title: string } }).en.title).toBe(
      `Waiver ${stamp}`,
    )
    expect(
      typeof registration.waiver?.snapshot === 'object'
        ? registration.waiver.snapshot?.id
        : registration.waiver?.snapshot,
    ).toBe(snapshot.id)

    const other = await createUser([])
    const second = await register(other, event)
    expect(
      typeof second.waiver?.snapshot === 'object'
        ? second.waiver.snapshot?.id
        : second.waiver?.snapshot,
    ).toBe(snapshot.id)

    const otherWaiver = await createWaiver()
    await expect(
      payload.update({
        collection: 'events',
        id: event.id,
        data: { waiver: otherWaiver } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/frozen/)
    const unchanged = await payload.update({
      collection: 'events',
      id: event.id,
      data: { registrationOpen: true } as never,
      user: admin as never,
      overrideAccess: true,
    })
    expect(unchanged.registrationOpen).toBe(true)

    // A reopened registration accepts again, and the stamp says when.
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'cancelled' } as never,
      user: member as never,
      overrideAccess: true,
    })
    const reopened = await register(member, event)
    expect(reopened.id).toBe(registration.id)
    expect(
      new Date(reopened.waiver!.acceptedAt!).getTime(),
    ).toBeGreaterThanOrEqual(
      new Date(registration.waiver!.acceptedAt!).getTime(),
    )
  })

  it('gives a registration a ticket code that resolves to it, a desk code, and a QR', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2100 })
    const member = await createUser([])
    const placed = await register(member, event)
    const registration = await payload.findByID({
      collection: 'registrations',
      id: placed.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(registration.publicId).toMatch(/^[0-9A-F]{16}$/)
    expect(registration.checkInCode).toMatch(
      /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
    )

    const code = computeTicketCode(payload.secret, registration.id)
    expect(code).toMatch(/^RSV-[0-9A-F]{16}-[0-9A-F]{10}$/)
    expect(parseTicketCode(code)?.publicId).toBe(registration.publicId)
    expect((await resolveTicketCode(payload, code))?.id).toBe(registration.id)
    expect(
      await resolveTicketCode(
        payload,
        code.slice(0, -1) + (code.endsWith('0') ? '1' : '0'),
      ),
    ).toBeNull()
    expect(await resolveTicketCode(payload, 'RSV-nonsense')).toBeNull()

    const req = await createPayloadRequest({ payload })
    req.routeParams = { code }
    const response = (await ticketQrEndpoint.handler(req)) as Response
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    const png = Buffer.from(await response.arrayBuffer())
    expect(png.subarray(1, 4).toString()).toBe('PNG')
  })

  it('writes to the registration at each moment, in its language, with the ticket when it holds a place', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await createEvent({
        capacity: 1,
        sessions: 1,
        startInHours: 2200,
      })
      await payload.update({
        collection: 'events',
        id: event.id,
        data: {
          links: [{ label: 'House rules', url: '/house-rules' }],
          sessions: (event.sessions ?? []).map((session) => ({
            ...session,
            place: 'The garden hall',
          })),
        } as never,
        overrideAccess: true,
      })
      const first = await createUser([])
      const second = await payload.create({
        collection: 'users',
        data: {
          email: `waitlist-${stamp}@example.test`,
          password: 'int-test-password-1',
          preferredLocale: 'es',
          grants: [],
        } as never,
        overrideAccess: true,
      })
      const held = await register(first, event)
      const waiting = await register(second as never, event)
      expect(waiting.status).toBe('waitlisted')

      const confirmedMail = await mailTo(sinkDir, first.email)
      expect(confirmedMail).toHaveLength(1)
      expect(confirmedMail[0]!.subject).toContain(event.title)
      expect(confirmedMail[0]!.text).toContain(
        computeTicketCode(payload.secret, held.id),
      )
      expect(confirmedMail[0]!.text).toContain(held.checkInCode!)
      expect(confirmedMail[0]!.text).toContain(ticketLink(held.id, 'en'))
      expect(confirmedMail[0]!.text).toContain('House rules')
      expect(confirmedMail[0]!.text).toContain('The garden hall')
      expect(confirmedMail[0]!.text).toContain(`Waiver ${stamp}`)

      const waitlistedMail = await mailTo(sinkDir, second.email as string)
      expect(waitlistedMail).toHaveLength(1)
      expect(waitlistedMail[0]!.subject).toContain('lista de espera')
      // No ticket while the place is not held; the waiver link still opens the registration's page.
      expect(waitlistedMail[0]!.text).not.toContain(waiting.checkInCode!)
      expect(waitlistedMail[0]!.text).not.toContain('Código de mostrador')

      await payload.update({
        collection: 'registrations',
        id: held.id,
        data: { status: 'cancelled' } as never,
        user: first as never,
        overrideAccess: true,
      })
      const cancelledMail = await mailTo(sinkDir, first.email)
      expect(cancelledMail).toHaveLength(2)
      expect(cancelledMail[1]!.subject).toMatch(/canceled/)
      // Staff are told once, with where the place went.
      const notice = (await mailTo(sinkDir, admin.email)).filter((told) =>
        told.subject.includes(event.title),
      )
      expect(notice).toHaveLength(1)
      expect(notice[0]!.subject).toMatch(/^Registration canceled/)
      expect(notice[0]!.text).toContain('The guest')
      expect(notice[0]!.text).toContain('1 registration was let in')

      const promotedMail = await mailTo(sinkDir, second.email as string)
      expect(promotedMail).toHaveLength(2)
      expect(promotedMail[1]!.subject).toContain('Se ha liberado una plaza')
      expect(promotedMail[1]!.text).toContain(
        computeTicketCode(payload.secret, waiting.id),
      )
      expect(promotedMail[1]!.text).toContain(ticketLink(waiting.id, 'es'))

      // The reminder: queued at confirmation, sent by the job, once.
      const jobs = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        where: {
          and: [
            { taskSlug: { equals: 'reservationRemindRegistration' } },
            { 'input.id': { equals: String(waiting.id) } },
          ],
        },
        overrideAccess: true,
      })
      expect(jobs.docs.length).toBeGreaterThanOrEqual(1)
      expect(
        await remindRegistration({
          id: String(waiting.id),
          links: {},
          payload,
        }),
      ).toBe('sent')
      expect(
        await remindRegistration({
          id: String(waiting.id),
          links: {},
          payload,
        }),
      ).toBe('skipped')
      const reminded = await mailTo(sinkDir, second.email as string)
      expect(reminded).toHaveLength(3)
      expect(reminded[2]!.text).toContain(
        computeTicketCode(payload.secret, waiting.id),
      )
      expect(reminded[2]!.text).toContain(ticketLink(waiting.id, 'es'))
    } finally {
      mail.sink = previousSink
    }
  })

  it('writes its times on the venue’s clock, wherever it is sent from', async () => {
    await deliverQueuedMail(payload)
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      // Half past midnight UTC is six in the morning in Kolkata, and the
      // evening before in Chicago: neither a test runner's zone nor a
      // developer's.
      const venue = await payload.create({
        collection: 'locations',
        data: {
          name: `Guest House ${stamp}`,
          slug: `guest-house-${stamp}`,
          timezone: 'Asia/Calcutta',
        } as never,
        overrideAccess: true,
      })
      const event = await payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location: venue.id,
          sessions: [
            {
              capacity: 5,
              endTime: '2027-10-04T02:30:00.000Z',
              label: 'Morning',
              startTime: '2027-10-04T00:30:00.000Z',
            },
          ],
          slug: `dawn-${stamp}`,
          title: `Dawn ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })
      const member = await createUser([])
      const held = await register(member, event as Event)
      const [confirmed] = await mailTo(sinkDir, member.email)
      expect(confirmed!.text).toContain('October 4, 2027')
      expect(confirmed!.text).toContain('6:00')
      expect(confirmed!.text).toContain('AM')

      // The desk is given the zone with the event, for its own clock.
      const onDesk = await getCheckInAnswer(
        await createPayloadRequest({ user: admin as never, payload }),
        held.id,
      )
      expect(onDesk.event.timezone).toBe('Asia/Calcutta')
    } finally {
      mail.sink = previousSink
    }
  })

  it("keeps a session typed in another zone on the location's clock, and one given as an instant at its instant", async () => {
    const venue = await payload.create({
      collection: 'locations',
      data: {
        name: `Side Hall ${stamp}`,
        slug: `side-hall-${stamp}`,
        timezone: 'America/New_York',
      } as never,
      overrideAccess: true,
    })
    const event = await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        attendance: 'any-sessions',
        location: venue.id,
        sessions: [
          {
            // 19:00 in Chicago, as the panel's picker sends a new row.
            capacity: 5,
            endTime: '2027-11-02T02:00:00.000Z',
            endTime_tz: 'America/Chicago',
            label: 'Typed',
            startTime: '2027-11-02T00:00:00.000Z',
            startTime_tz: 'America/Chicago',
          },
          {
            capacity: 5,
            endTime: '2027-11-03T02:00:00.000Z',
            label: 'Given',
            startTime: '2027-11-03T00:00:00.000Z',
          },
        ],
        slug: `side-${stamp}`,
        title: `Side ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })
    const [typed, given] = (event as Event).sessions!
    // 19:00 in New York.
    expect(typed!.startTime).toBe('2027-11-01T23:00:00.000Z')
    expect(typed!.endTime).toBe('2027-11-02T01:00:00.000Z')
    expect(given!.startTime).toBe('2027-11-03T00:00:00.000Z')
    for (const session of [typed!, given!]) {
      expect(session.startTime_tz).toBe('America/New_York')
      expect(session.endTime_tz).toBe('America/New_York')
    }

    // A zone chosen on a saved row reads the time there: the instant stays.
    const chosen = (await payload.update({
      collection: 'events',
      data: {
        sessions: [
          {
            ...typed,
            endTime_tz: 'Asia/Calcutta',
            startTime_tz: 'Asia/Calcutta',
          },
          given,
        ],
      } as never,
      id: event.id,
      overrideAccess: true,
    })) as Event
    expect(chosen.sessions![0]!.startTime).toBe('2027-11-01T23:00:00.000Z')
    expect(chosen.sessions![0]!.startTime_tz).toBe('America/New_York')
  })

  it('keeps an all-day session on its calendar days, far west and far east of UTC', async () => {
    const openVenue = (name: string, timezone: string) =>
      payload.create({
        collection: 'locations',
        data: {
          name: `${name} ${stamp}`,
          slug: `${name}-${stamp}`,
          timezone,
        } as never,
        overrideAccess: true,
      })
    const create = (
      name: string,
      location: number | string,
      sessions: Record<string, unknown>[],
    ) =>
      payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location,
          sessions: sessions.map((session) => ({ capacity: 5, ...session })),
          slug: `${name}-${stamp}`,
          title: `${name} ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      }) as Promise<Event>
    const read = async (id: number | string) =>
      (await payload.findByID({
        collection: 'events',
        depth: 0,
        id,
        overrideAccess: true,
      })) as Event

    const west = await openVenue('far-west', 'Pacific/Midway')
    const east = await openVenue('far-east', 'Pacific/Auckland')
    // 4 to 6 October as the panel's day picker sends them, noon in UTC
    // wherever the editor is, with the app's zone beside the unused times.
    const picked = {
      allDay: true,
      endTime_tz: 'America/Chicago',
      firstDay: '2027-10-04T12:00:00.000Z',
      lastDay: '2027-10-06T12:00:00.000Z',
      startTime_tz: 'America/Chicago',
    }
    const days = {
      allDay: true,
      firstDay: '2027-10-04T12:00:00.000Z',
      lastDay: '2027-10-06T12:00:00.000Z',
    }
    const inWest = await create('all-day-west', west.id, [picked])
    // The first moment of the first day and the last of the last, there.
    expect((await read(inWest.id)).sessions![0]).toMatchObject({
      ...days,
      endTime: '2027-10-07T10:59:59.999Z',
      endTime_tz: 'Pacific/Midway',
      startTime: '2027-10-04T11:00:00.000Z',
      startTime_tz: 'Pacific/Midway',
    })
    const inEast = await create('all-day-east', east.id, [picked])
    expect(await read(inEast.id)).toMatchObject({
      allDay: true,
      endTime: '2027-10-06T10:59:59.999Z',
      sessions: [
        {
          ...days,
          endTime: '2027-10-06T10:59:59.999Z',
          startTime: '2027-10-03T11:00:00.000Z',
        },
      ],
      startTime: '2027-10-03T11:00:00.000Z',
    })

    // One day, given as a day alone, with no last day; times sent are not
    // read. Beside a session with hours the event is not all-day.
    const mixed = await create('all-day-mixed', east.id, [
      {
        allDay: true,
        endTime: '2020-01-01T00:00:00.000Z',
        firstDay: '2027-10-04',
        startTime: '2020-01-01T00:00:00.000Z',
      },
      {
        endTime: '2027-10-05T10:59:00.000Z',
        // Days left on a session with hours are cleared.
        firstDay: '2027-10-04',
        startTime: '2027-10-04T11:00:00.000Z',
      },
    ])
    const [oneDay, withHours] = (await read(mixed.id)).sessions!
    expect(oneDay).toMatchObject({
      endTime: '2027-10-04T10:59:59.999Z',
      firstDay: '2027-10-04T12:00:00.000Z',
      lastDay: '2027-10-04T12:00:00.000Z',
      startTime: '2027-10-03T11:00:00.000Z',
    })
    // From 00:00 to 23:59 as typed: nothing makes it a whole day.
    expect(withHours).toMatchObject({
      allDay: false,
      endTime: '2027-10-05T10:59:00.000Z',
      firstDay: null,
      lastDay: null,
      startTime: '2027-10-04T11:00:00.000Z',
    })
    expect((await read(mixed.id)).allDay).toBe(false)

    // The last day is not before the first, and a first day is needed.
    await expect(
      create('all-day-backwards', west.id, [
        { ...picked, lastDay: '2027-10-03T12:00:00.000Z' },
      ]),
    ).rejects.toMatchObject({
      data: { errors: [{ path: 'sessions.0.lastDay' }] },
    })
    await expect(
      create('all-day-none', west.id, [{ allDay: true }]),
    ).rejects.toMatchObject({
      data: {
        errors: expect.arrayContaining([
          expect.objectContaining({ path: 'sessions.0.firstDay' }),
        ]),
      },
    })

    // A registration takes a place as at any session, and holds the days.
    const member = await createUser([])
    const held = await register(member, inWest)
    expect(held.sessions![0]).toMatchObject({
      firstDay: days.firstDay,
      lastDay: days.lastDay,
      startTime: '2027-10-04T11:00:00.000Z',
    })

    // The event moves to the other side of UTC, then its location's zone is
    // corrected: the days stay, and the moments follow.
    const moved = (await payload.update({
      collection: 'events',
      data: { location: east.id } as never,
      id: inWest.id,
      overrideAccess: true,
    })) as Event
    expect(moved.sessions![0]).toMatchObject({
      ...days,
      startTime: '2027-10-03T11:00:00.000Z',
      startTime_tz: 'Pacific/Auckland',
    })
    await payload.update({
      collection: 'locations',
      data: { timezone: 'Pacific/Honolulu' } as never,
      id: east.id,
      overrideAccess: true,
    })
    const { docs: jobs } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: SYNC_EVENT_TIMEZONES_TASK } },
          { 'input.location': { equals: String(east.id) } },
        ],
      },
    })
    await payload.jobs.runByID({ id: jobs[0]!.id, overrideAccess: true })
    expect((await read(inWest.id)).sessions![0]).toMatchObject({
      ...days,
      endTime: '2027-10-07T09:59:59.999Z',
      startTime: '2027-10-04T10:00:00.000Z',
      startTime_tz: 'Pacific/Honolulu',
    })
    const followed = (await payload.findByID({
      collection: 'registrations',
      id: held.id,
      overrideAccess: true,
    })) as Registration
    expect(followed.sessions![0]).toMatchObject({
      firstDay: days.firstDay,
      lastDay: days.lastDay,
      startTime: '2027-10-04T10:00:00.000Z',
    })
  })

  it('prints the days of an all-day session, with no hours, in its emails, its pass and its calendar', async () => {
    await deliverQueuedMail(payload)
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const venue = await payload.create({
        collection: 'locations',
        data: {
          name: `Festival Ground ${stamp}`,
          slug: `festival-ground-${stamp}`,
          timezone: 'Pacific/Auckland',
        } as never,
        overrideAccess: true,
      })
      const create = (name: string, data: Record<string, unknown>) =>
        payload.create({
          collection: 'events',
          data: {
            _status: 'published',
            attendance: 'any-sessions',
            location: venue.id,
            slug: `${name}-${stamp}`,
            title: `${name} ${stamp}`,
            waiver: waiverId,
            ...data,
          } as never,
          overrideAccess: true,
        }) as Promise<Event>
      const festival = await create('festival', {
        sessions: [
          {
            allDay: true,
            capacity: 5,
            firstDay: '2027-10-04T12:00:00.000Z',
            lastDay: '2027-10-06T12:00:00.000Z',
          },
          {
            allDay: true,
            capacity: 5,
            firstDay: '2027-10-08T12:00:00.000Z',
            label: 'Closing day',
          },
        ],
      })
      const member = await createUser([])
      const held = await register(member, festival)
      // A range is written with thin spaces.
      const plain = (value: string) => value.replaceAll('\u2009', ' ')
      const [confirmed] = await mailTo(sinkDir, member.email)
      const words = plain(confirmed!.text)
      expect.soft(words).toContain('October 4 – 6, 2027')
      expect.soft(words).toContain('Closing day (October 8, 2027)')
      expect.soft(words).not.toMatch(/\d:\d\d|NZDT|GMT/)

      const pass = await buildTicketPass({ payload, registration: held })
      expect
        .soft(pass.sessions.map(({ text }) => plain(text)))
        .toEqual([
          'Monday, October 4 – Wednesday, October 6, 2027',
          'Friday, October 8, 2027',
        ])

      const announced = plain(
        JSON.stringify(
          buildEventMail({
            event: (await payload.findByID({
              collection: 'events',
              depth: 1,
              id: festival.id,
              overrideAccess: true,
            })) as Event,
            locale: 'en',
            payload,
          })!.body,
        ),
      )
      expect.soft(announced).toContain('October 4 – 8, 2027')
      expect.soft(announced).not.toMatch(/\d:\d\d (AM|PM)/)

      // A day nobody registers for blocks no one's time.
      const holiday = await create('holiday', {
        registrationOpen: false,
        sessions: [{ allDay: true, firstDay: '2027-10-04T12:00:00.000Z' }],
      })
      const read = async (event: Event) =>
        (await getCalendar(payload, { event: event.slug, locale: 'en' })).ics
      expect(await read(festival)).toContain(
        'DTSTART;VALUE=DATE:20271004\r\nDTEND;VALUE=DATE:20271007\r\n',
      )
      expect(await read(festival)).not.toContain('TRANSP')
      expect(await read(holiday)).toContain(
        'DTSTART;VALUE=DATE:20271004\r\nDTEND;VALUE=DATE:20271005\r\n',
      )
      expect(await read(holiday)).toContain('TRANSP:TRANSPARENT\r\n')
    } finally {
      mail.sink = previousSink
    }
  })

  it('answers with a valid calendar for a location that has no event yet', async () => {
    const venue = await payload.create({
      collection: 'locations',
      data: {
        name: `Quiet Hall ${stamp}`,
        slug: `quiet-hall-${stamp}`,
        timezone: 'Asia/Calcutta',
      } as never,
      overrideAccess: true,
    })
    const { entries, ics } = await getCalendar(payload, {
      locale: 'en',
      location: venue.slug as string,
    })
    expect(entries).toEqual([])
    expect(ics).toContain('\r\nBEGIN:VTIMEZONE\r\nTZID:Asia/Calcutta\r\n')
  })

  it("keeps the times registration opens and closes on the location's clock, and closes after it opens", async () => {
    const venue = await payload.create({
      collection: 'locations',
      data: {
        name: `Window Hall ${stamp}`,
        slug: `window-hall-${stamp}`,
        timezone: 'America/New_York',
      } as never,
      overrideAccess: true,
    })
    const save = (id: number | string, data: Record<string, unknown>) =>
      payload.update({
        collection: 'events',
        data: data as never,
        id,
        overrideAccess: true,
      }) as Promise<Event>
    // 09:00 on 1 October and 17:00 on 20 October in Chicago, as the panel's
    // picker sends them to a site whose own zone that is.
    const typed = {
      registrationClosesAt: '2027-10-20T22:00:00.000Z',
      registrationClosesAt_tz: 'America/Chicago',
      registrationOpensAt: '2027-10-01T14:00:00.000Z',
      registrationOpensAt_tz: 'America/Chicago',
    }
    const create = (name: string, data: Record<string, unknown>) =>
      payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location: venue.id,
          sessions: [
            {
              capacity: 5,
              endTime: '2027-11-02T01:00:00.000Z',
              startTime: '2027-11-01T23:00:00.000Z',
            },
          ],
          slug: `${name}-${stamp}`,
          title: `${name} ${stamp}`,
          waiver: waiverId,
          ...data,
        } as never,
        overrideAccess: true,
      }) as Promise<Event>

    // 09:00 and 17:00 in New York.
    const onItsClock = {
      registrationClosesAt: '2027-10-20T21:00:00.000Z',
      registrationClosesAt_tz: 'America/New_York',
      registrationOpensAt: '2027-10-01T13:00:00.000Z',
      registrationOpensAt_tz: 'America/New_York',
    }
    const event = await create('window-new', typed)
    expect(event).toMatchObject(onItsClock)
    // Another save leaves them.
    expect(await save(event.id, { title: `Renamed ${stamp}` })).toMatchObject(
      onItsClock,
    )
    // Set on an event that had none.
    const plain = await create('window-later', {})
    expect(plain.registrationOpensAt ?? null).toBeNull()
    expect(await save(plain.id, typed)).toMatchObject(onItsClock)

    // Closing at or before the opening is refused, by the field.
    for (const registrationClosesAt of [
      '2027-09-30T13:00:00.000Z',
      '2027-10-01T13:00:00.000Z',
    ]) {
      await expect(
        save(event.id, { registrationClosesAt }),
      ).rejects.toMatchObject({
        data: { errors: [{ path: 'registrationClosesAt' }] },
      })
    }
    // One side alone has nothing to be held against.
    await save(event.id, { registrationClosesAt: null })
    await save(event.id, {
      registrationClosesAt: '2027-09-30T13:00:00.000Z',
      registrationOpensAt: null,
    })
    await save(event.id, onItsClock)

    // The location's zone is corrected: the same clock there, with sessions.
    await payload.update({
      collection: 'locations',
      data: { timezone: 'America/Los_Angeles' } as never,
      id: venue.id,
      overrideAccess: true,
    })
    const { docs: jobs } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: SYNC_EVENT_TIMEZONES_TASK } },
          { 'input.location': { equals: String(venue.id) } },
        ],
      },
    })
    expect(jobs).toHaveLength(1)
    await payload.jobs.runByID({ id: jobs[0]!.id, overrideAccess: true })
    expect(
      await payload.findByID({
        collection: 'events',
        depth: 0,
        id: event.id,
        overrideAccess: true,
      }),
    ).toMatchObject({
      registrationClosesAt: '2027-10-21T00:00:00.000Z',
      registrationClosesAt_tz: 'America/Los_Angeles',
      registrationOpensAt: '2027-10-01T16:00:00.000Z',
      registrationOpensAt_tz: 'America/Los_Angeles',
    })
  })

  it('moves every session at a corrected location to the same clock, past ones and registrations with them', async () => {
    const venue = await payload.create({
      collection: 'locations',
      data: {
        name: `Prairie Hall ${stamp}`,
        slug: `prairie-hall-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    const at = (name: string, startTime: string) =>
      payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location: venue.id,
          sessions: [
            {
              capacity: 5,
              endTime: new Date(
                new Date(startTime).getTime() + 2 * HOUR,
              ).toISOString(),
              startTime,
            },
          ],
          slug: `${name}-${stamp}`,
          title: `${name} ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      }) as Promise<Event>
    // 19:00 in Chicago, one ahead and one past.
    const ahead = await at('prairie-ahead', '2027-11-02T00:00:00.000Z')
    const past = await at('prairie-past', '2025-11-01T00:00:00.000Z')
    // A draft saved over a published event: writing it would publish it.
    const drafted = await at('prairie-drafted', '2027-11-02T00:00:00.000Z')
    const draftedGuest = await createUser([])
    const heldAtDrafted = await register(draftedGuest, drafted)
    await payload.update({
      collection: 'events',
      data: { title: `Unpublished ${stamp}` } as never,
      draft: true,
      id: drafted.id,
      overrideAccess: true,
    })
    // An event never published: moved, and still a draft.
    const neverPublished = (await payload.create({
      collection: 'events',
      data: {
        _status: 'draft',
        attendance: 'any-sessions',
        location: venue.id,
        sessions: [
          {
            capacity: 5,
            endTime: '2027-11-02T02:00:00.000Z',
            startTime: '2027-11-02T00:00:00.000Z',
          },
        ],
        slug: `prairie-never-${stamp}`,
        title: `prairie-never ${stamp}`,
        waiver: waiverId,
      } as never,
      draft: true,
      overrideAccess: true,
    })) as Event
    const member = await createUser([])
    const held = await register(member, ahead)

    // Whoever keeps the locations may not correct a zone.
    const keeper = await createUser(['location:administrator'])
    await payload.update({
      collection: 'locations',
      data: { timezone: 'America/New_York' } as never,
      id: venue.id,
      overrideAccess: false,
      user: keeper as never,
    })
    const kept = await payload.findByID({
      collection: 'locations',
      id: venue.id,
      overrideAccess: true,
    })
    expect(kept.timezone).toBe('America/Chicago')

    await payload.update({
      collection: 'locations',
      data: { timezone: 'America/New_York' } as never,
      id: venue.id,
      overrideAccess: true,
    })
    const { docs: jobs } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: SYNC_EVENT_TIMEZONES_TASK } },
          { 'input.location': { equals: String(venue.id) } },
        ],
      },
    })
    expect(jobs).toHaveLength(1)
    await payload.jobs.runByID({ id: jobs[0]!.id, overrideAccess: true })

    const reread = async (id: number | string) =>
      (await payload.findByID({
        collection: 'events',
        id,
        overrideAccess: true,
      })) as Event
    // 19:00 in New York: an hour earlier.
    const [moved] = (await reread(ahead.id)).sessions!
    expect(moved!.startTime).toBe('2027-11-01T23:00:00.000Z')
    expect(moved!.startTime_tz).toBe('America/New_York')
    const [before] = (await reread(past.id)).sessions!
    expect(before!.startTime).toBe('2025-10-31T23:00:00.000Z')
    const stillDraft = await reread(neverPublished.id)
    expect(stillDraft._status).toBe('draft')
    expect(stillDraft.sessions![0]!.startTime).toBe('2027-11-01T23:00:00.000Z')
    const live = await reread(drafted.id)
    expect(live._status).toBe('published')
    expect(live.title).toBe(drafted.title)
    expect(live.sessions![0]!.startTime).toBe('2027-11-02T00:00:00.000Z')
    // Its registrations follow now; the event, when its draft is published.
    const atDrafted = (await payload.findByID({
      collection: 'registrations',
      id: heldAtDrafted.id,
      overrideAccess: true,
    })) as Registration
    expect(atDrafted.sessions![0]!.startTime).toBe('2027-11-01T23:00:00.000Z')
    // The reminder is queued again for the moved start.
    const { docs: reminders } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      sort: '-createdAt',
      where: {
        and: [
          { taskSlug: { equals: 'reservationRemindRegistration' } },
          { 'input.id': { equals: String(held.id) } },
        ],
      },
    })
    expect(new Date(reminders[0]!.waitUntil as string).getTime()).toBe(
      new Date('2027-11-01T23:00:00.000Z').getTime() -
        getReservationOptions(payload).deadlines.reminderHoursBefore * HOUR,
    )
    const registration = (await payload.findByID({
      collection: 'registrations',
      id: held.id,
      overrideAccess: true,
    })) as Registration
    expect(registration.sessions![0]!.startTime).toBe(
      '2027-11-01T23:00:00.000Z',
    )
    expect(registration.startTime).toBe('2027-11-01T23:00:00.000Z')

    // A second run finds nothing to move.
    const again = await payload.jobs.queue({
      input: { location: String(venue.id) },
      overrideAccess: true,
      task: SYNC_EVENT_TIMEZONES_TASK,
    } as never)
    await payload.jobs.runByID({ id: again.id, overrideAccess: true })
    expect((await reread(ahead.id)).sessions![0]!.startTime).toBe(
      '2027-11-01T23:00:00.000Z',
    )
  })

  it("keeps a member's change made while a zone correction moves their event", async () => {
    const venue = await payload.create({
      collection: 'locations',
      data: {
        name: `Mill Hall ${stamp}`,
        slug: `mill-hall-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        attendance: 'any-sessions',
        location: venue.id,
        sessions: [
          {
            capacity: 5,
            endTime: '2027-11-02T02:00:00.000Z',
            startTime: '2027-11-02T00:00:00.000Z',
          },
          {
            capacity: 5,
            endTime: '2027-11-03T02:00:00.000Z',
            startTime: '2027-11-03T00:00:00.000Z',
          },
        ],
        slug: `mill-${stamp}`,
        title: `Mill ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })) as Event
    const [first] = sessionIds(event)
    const member = await createUser([])
    const held = await register(member, event)
    await payload.update({
      collection: 'locations',
      data: { timezone: 'America/New_York' } as never,
      id: venue.id,
      overrideAccess: true,
    })
    const {
      docs: [job],
    } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: SYNC_EVENT_TIMEZONES_TASK } },
          { 'input.location': { equals: String(venue.id) } },
        ],
      },
    })
    // The member drops a session just after the job has read the
    // registrations.
    let changing: Promise<unknown> | undefined
    let raced = false
    const find = payload.find.bind(payload)
    const spy = vi.spyOn(payload, 'find').mockImplementation((async (
      args: Parameters<typeof find>[0],
    ) => {
      const found = await find(args)
      if (
        !changing &&
        args.collection === 'registrations' &&
        JSON.stringify(args.where).includes(
          `"equals":${JSON.stringify(event.id)}`,
        )
      ) {
        changing = call(changeRegistrationEndpoint, {
          body: { sessionIds: [first] },
          routeParams: { id: String(held.id) },
          user: member,
        })
        raced = await settlesWithin(changing, 1500)
      }
      return found
    }) as never)
    try {
      await payload.jobs.runByID({ id: job!.id, overrideAccess: true })
    } finally {
      spy.mockRestore()
    }
    expect(await changing).toMatchObject({ status: 200 })
    const kept = (await storedRegistration(held.id)) as Registration
    expect(raced).toBe(false)
    expect(kept.sessions!.map((row) => row.session)).toEqual([first])
    // 19:00 in New York.
    expect(kept.sessions![0]!.startTime).toBe('2027-11-01T23:00:00.000Z')
  })

  it('carries on after the last event it moved when a zone correction runs out of time', async () => {
    const venue = await payload.create({
      collection: 'locations',
      data: {
        name: `Ridge Hall ${stamp}`,
        slug: `ridge-hall-${stamp}`,
        timezone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
    const at = async (name: string) =>
      (await payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location: venue.id,
          sessions: [
            {
              capacity: 5,
              endTime: '2027-11-02T02:00:00.000Z',
              startTime: '2027-11-02T00:00:00.000Z',
            },
          ],
          slug: `${name}-${stamp}`,
          title: `${name} ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })) as Event
    const earlier = await at('ridge-one')
    await at('ridge-two')
    await payload.update({
      collection: 'locations',
      data: { timezone: 'America/New_York' } as never,
      id: venue.id,
      overrideAccess: true,
    })
    const jobsAt = async () =>
      (
        await payload.find({
          collection: 'payload-jobs',
          depth: 0,
          overrideAccess: true,
          sort: 'createdAt',
          where: {
            and: [
              { taskSlug: { equals: SYNC_EVENT_TIMEZONES_TASK } },
              { 'input.location': { equals: String(venue.id) } },
            ],
          },
        })
      ).docs
    const [job] = await jobsAt()
    // The clock runs past the job's budget once the first event is written.
    const now = Date.now.bind(Date)
    let skew = 0
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now() + skew)
    const update = payload.update.bind(payload)
    const writes = vi.spyOn(payload, 'update').mockImplementation((async (
      args: Parameters<typeof update>[0],
    ) => {
      const written = await update(args)
      if (args.collection === 'events') skew = 60_000
      return written
    }) as never)
    try {
      await payload.jobs.runByID({ id: job!.id, overrideAccess: true })
    } finally {
      writes.mockRestore()
      clock.mockRestore()
    }
    const next = (await jobsAt()).find((each) => each.id !== job!.id)
    expect(next?.input).toMatchObject({
      after: String(earlier.id),
      location: String(venue.id),
    })
  })

  it('lets an editor who only manages events move a session that has registrations', async () => {
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        attendance: 'any-sessions',
        sessions: [
          {
            capacity: 5,
            endTime: '2027-12-02T02:00:00.000Z',
            startTime: '2027-12-02T00:00:00.000Z',
          },
        ],
        slug: `editor-moves-${stamp}`,
        title: `Editor moves ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })) as Event
    const [only] = sessionIds(event)
    const held = await register(await createUser([]), event, { ids: [only!] })
    const editor = await createUser([])
    const access = getReservationOptions(payload).access
    const manageEvents = access.manageEvents
    access.manageEvents = (args) =>
      String(args.req.user?.id) === String(editor.id) || manageEvents(args)
    try {
      await payload.update({
        collection: 'events',
        data: {
          sessions: (event.sessions ?? []).map((session) => ({
            ...session,
            endTime: '2027-12-02T04:00:00.000Z',
            startTime: '2027-12-02T02:00:00.000Z',
          })),
        } as never,
        id: event.id,
        overrideAccess: false,
        user: editor as never,
      })
    } finally {
      access.manageEvents = manageEvents
    }
    expect(
      ((await storedRegistration(held.id)) as Registration).startTime,
    ).toBe('2027-12-02T02:00:00.000Z')
  })

  it("moves a registration with its session's time, and tells its guest once", async () => {
    await deliverQueuedMail(payload)
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const venue = await payload.create({
        collection: 'locations',
        data: {
          name: `Lakeside Hall ${stamp}`,
          slug: `lakeside-hall-${stamp}`,
          timezone: 'America/Chicago',
        } as never,
        overrideAccess: true,
      })
      // 19:00 and 21:00 in Chicago, on two evenings.
      const event = (await payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location: venue.id,
          sessions: [
            {
              capacity: 5,
              endTime: '2027-11-02T02:00:00.000Z',
              startTime: '2027-11-02T00:00:00.000Z',
            },
            {
              capacity: 5,
              endTime: '2027-11-03T02:00:00.000Z',
              startTime: '2027-11-03T00:00:00.000Z',
            },
          ],
          slug: `lakeside-${stamp}`,
          title: `Lakeside ${stamp}`,
          waiver: waiverId,
        } as never,
        overrideAccess: true,
      })) as Event
      const [first, second] = sessionIds(event)
      const moving = await createUser([])
      const staying = await createUser([])
      const held = await register(moving, event, { ids: [first!] })
      await register(staying, event, { ids: [second!] })
      expect(await mailTo(sinkDir, moving.email)).toHaveLength(1)

      // The first evening moves two hours later.
      const sessions = (event.sessions ?? []).map((session, index) =>
        index === 0
          ? {
              ...session,
              endTime: '2027-11-02T04:00:00.000Z',
              startTime: '2027-11-02T02:00:00.000Z',
            }
          : session,
      )
      // A draft moves nobody.
      await payload.update({
        collection: 'events',
        data: { sessions } as never,
        draft: true,
        id: event.id,
        overrideAccess: true,
      })
      expect(
        ((await storedRegistration(held.id)) as Registration).startTime,
      ).toBe('2027-11-02T00:00:00.000Z')

      await payload.update({
        collection: 'events',
        data: { _status: 'published', sessions } as never,
        id: event.id,
        overrideAccess: true,
      })
      const following = (await storedRegistration(held.id)) as Registration
      expect(following.sessions![0]!.startTime).toBe('2027-11-02T02:00:00.000Z')
      expect(following.startTime).toBe('2027-11-02T02:00:00.000Z')
      expect(following.endTime).toBe('2027-11-02T04:00:00.000Z')
      // The reminder is queued again for the moved start.
      const { docs: reminders } = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        overrideAccess: true,
        sort: '-createdAt',
        where: {
          and: [
            { taskSlug: { equals: 'reservationRemindRegistration' } },
            { 'input.id': { equals: String(held.id) } },
          ],
        },
      })
      expect(new Date(reminders[0]!.waitUntil as string).getTime()).toBe(
        new Date('2027-11-02T02:00:00.000Z').getTime() -
          getReservationOptions(payload).deadlines.reminderHoursBefore * HOUR,
      )
      const told = await mailTo(sinkDir, moving.email)
      expect(told).toHaveLength(2)
      expect(told[1]!.subject).toBe(`New time for Lakeside ${stamp}`)
      // The new time, then the one it had.
      expect(told[1]!.text).toMatch(
        /9:00[\s\S]*11:00[\s\S]*before the change[\s\S]*7:00/i,
      )
      // A guest whose session did not move hears nothing.
      expect(await mailTo(sinkDir, staying.email)).toHaveLength(1)

      // Saved again, nothing moves and nobody is told twice.
      await payload.update({
        collection: 'events',
        data: { title: `Lakeside ${stamp}` } as never,
        id: event.id,
        overrideAccess: true,
      })
      expect(await mailTo(sinkDir, moving.email)).toHaveLength(2)
    } finally {
      mail.sink = previousSink
    }
  })

  it('writes once the change is kept, and never for one rolled back', async () => {
    // What earlier tests queued goes first, to the sink they had.
    await deliverQueuedMail(payload)
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await createEvent({ capacity: 5, startInHours: 2300 })
      const member = await createUser([])
      const held = await register(member, event)
      expect(await mailTo(sinkDir, member.email)).toHaveLength(1)

      const cancel = async () => {
        const req = await createPayloadRequest({
          user: member as never,
          payload,
        })
        await initTransaction(req)
        await payload.update({
          collection: 'registrations',
          id: held.id,
          data: { status: 'cancelled' } as never,
          overrideAccess: true,
          req,
        })
        return req
      }
      // Inside the write, nothing has gone, and the rollback sends nothing.
      const rolledBack = await cancel()
      expect(readdirSync(sinkDir)).toHaveLength(1)
      await killTransaction(rolledBack)
      expect(await mailTo(sinkDir, member.email)).toHaveLength(1)

      const kept = await cancel()
      expect(readdirSync(sinkDir)).toHaveLength(1)
      await commitTransaction(kept)
      const told = await mailTo(sinkDir, member.email)
      expect(told).toHaveLength(2)
      expect(told[1]!.subject).toMatch(/canceled/)
    } finally {
      mail.sink = previousSink
    }
  })
})

describe('settling outside the processor', () => {
  it('shows a registration how to pay by the method it declared, reminds it once, and never cancels it', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      // The ways to pay, as a site lists them in `waysToPay`.
      Object.assign(getPaymentOptions(payload), {
        waysToPay: [
          { handle: 'giving@example.test', method: 'zelle' },
          { method: 'check', payee: 'Example Organization' },
        ],
      })
      const event = await createEvent({ capacity: 5, startInHours: 2400 })
      await payload.update({
        collection: 'events',
        id: event.id,
        data: {
          pricing: {
            amount: 2500,
            currency: 'usd',
            mode: 'fixed',
            paymentReminderDays: 14,
            settlement: 'on-arrival',
            unit: 'per-person',
          },
        } as never,
        overrideAccess: true,
      })
      const priced = await payload.findByID({
        collection: 'events',
        id: event.id,
        depth: 0,
        overrideAccess: true,
      })

      // Through the endpoint, as the member's form sends it.
      const member = await createUser([])
      const placed = await call(requestRegistrationEndpoint, {
        body: {
          declaredMethod: 'zelle',
          eventId: priced.id,
          party: [],
          sessionIds: sessionIds(priced),
          waiverAccepted: true,
        },
        user: member,
      })
      expect(placed.status).toBe(201)
      expect(placed.body.status).toBe('confirmed')
      expect(placed.body.payment).toMatchObject({
        amountAgreed: 2500,
        declaredMethod: 'zelle',
        settlement: 'on-arrival',
        status: 'due',
      })
      expect(placed.body.checkoutUrl).toBeNull()

      // The confirmation says what is owing and gives the declared method's row alone.
      const confirmed = await mailTo(sinkDir, member.email)
      expect(confirmed).toHaveLength(1)
      expect(confirmed[0]!.text).toContain('$25.00 is still to pay')
      expect(confirmed[0]!.text).toContain(
        'Send by Zelle to giving@example.test.',
      )
      expect(confirmed[0]!.text).not.toContain(
        'Make your check payable to Example Organization.',
      )

      // A guest who declared nothing is given every row.
      const undecided = await createUser([])
      await register(undecided, priced)
      const every = (await mailTo(sinkDir, undecided.email))[0]!.text
      expect(every).toContain('Send by Zelle to giving@example.test.')
      expect(every).toContain(
        'Make your check payable to Example Organization.',
      )

      // The desk's list says who owes what, and how they meant to pay.
      const rows = await getCheckInRows({ event: priced, payload })
      expect(
        rows.find((row) => row.id === String(placed.body.id)),
      ).toMatchObject({ declaredMethod: 'zelle', owing: 2500 })

      // The reminder is queued for the price's days before the start.
      const jobs = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        where: {
          and: [
            { taskSlug: { equals: 'reservationRemindPayment' } },
            { 'input.id': { equals: String(placed.body.id) } },
          ],
        },
        overrideAccess: true,
      })
      expect(jobs.docs).toHaveLength(1)
      expect(new Date(jobs.docs[0]!.waitUntil as string).getTime()).toBe(
        new Date(placed.body.startTime).getTime() - 14 * 24 * 60 * 60 * 1000,
      )
      expect(getPaymentReminderTime(placed.body.startTime, null)).toBeNull()
      expect(
        getPaymentReminderTime(
          new Date(Date.now() + 3_600_000).toISOString(),
          14,
        ),
      ).toBeNull()

      // Sent once, with how to pay and no ticket to confuse it; the place stands.
      expect(
        await remindPayment({
          collection: 'registrations',
          id: String(placed.body.id),
          links: {},
          payload,
        }),
      ).toBe('sent')
      expect(
        await remindPayment({
          collection: 'registrations',
          id: String(placed.body.id),
          links: {},
          payload,
        }),
      ).toBe('skipped')
      const reminded = await mailTo(sinkDir, member.email)
      expect(reminded).toHaveLength(2)
      expect(reminded[1]!.subject).toContain('$25.00 to pay')
      expect(reminded[1]!.text).toContain(
        'Send by Zelle to giving@example.test.',
      )
      const after = await payload.findByID({
        collection: 'registrations',
        id: placed.body.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(after.status).toBe('confirmed')
      expect(after.payment?.reminderSentAt).toBeTruthy()

      // Paid in the meantime, there is nothing to remind.
      const settledId = (
        await payload.find({
          collection: 'registrations',
          depth: 0,
          where: { customer: { equals: undecided.id } },
          overrideAccess: true,
        })
      ).docs[0]!.id
      await payload.update({
        collection: 'registrations',
        id: settledId,
        data: {
          payment: {
            entries: [{ amount: 2500, method: 'check', reference: '1042' }],
          },
        } as never,
        user: admin as never,
        overrideAccess: true,
      })
      expect(
        await remindPayment({
          collection: 'registrations',
          id: String(settledId),
          links: {},
          payload,
        }),
      ).toBe('skipped')
    } finally {
      mail.sink = previousSink
    }
  })
})

describe('the desk', () => {
  // The narrowest role that does the job: no admin panel, and no
  // registration read through the collection.
  let desk: User
  beforeAll(async () => {
    desk = await createUser(['reservation:check-in'])
  })

  it('reads a scanned ticket for whoever works the desk, and for nobody else', async () => {
    const event = await createEvent({ capacity: 5 })
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    const code = (await storedRegistration(registration.id)).ticketCode!
    const read = (user: User, ticket = code) =>
      call(checkInByCodeEndpoint, {
        body: undefined,
        routeParams: { code: ticket },
        user,
      })

    // The desk gets its own view: the party, the session it is working,
    // and no account.
    const scanned = await read(desk)
    expect(scanned.status).toBe(200)
    expectNoAccount(scanned.body)
    expect(scanned.body).toMatchObject({
      code,
      currentSession: sessionIds(event)[0],
      event: { id: String(event.id) },
      id: String(registration.id),
      status: 'confirmed',
    })
    expect(scanned.body.attendees).toHaveLength(2)

    // The ticket's owner sees their ticket on its page, not here, and a
    // role that does not work the desk sees nothing either.
    expect((await read(member)).status).toBe(403)
    expect(
      (await read(await createUser(['reservation:stay-coordinator']))).status,
    ).toBe(403)

    // A code this server did not issue is only that, to the desk; to
    // anyone else, the desk's refusal comes first.
    const forged = `${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`
    expect((await read(desk, forged)).status).toBe(404)
    expect((await read(desk, 'not-a-code')).status).toBe(404)
    expect((await read(member, forged)).status).toBe(403)
  })

  it('opens an event, a desk screen or a ticket to whoever may see it, and nothing to anyone else', async () => {
    const event = await createEvent({ capacity: 5 })
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    const code = (await storedRegistration(registration.id)).ticketCode!
    const as = (user: null | User) =>
      createPayloadRequest({ payload, user: (user ?? undefined) as never })
    const open = async (
      user: null | User,
      args: { code: string; key?: string; view?: string },
    ) => getCheckIn(await as(user), args)
    const notFound = { status: 404 }

    // The desk's front page lists the event, its registrations counted.
    const listed = await getCheckInEvents(await as(desk))
    expect(listed.find((each) => each.id === String(event.id))).toMatchObject({
      registrations: 1,
      title: event.title,
    })
    await expect(getCheckInEvents(await as(member))).rejects.toMatchObject(
      notFound,
    )

    // For the desk: an event id is its list, a ticket code its desk
    // screen, or the ticket when asked for it.
    const list = await open(desk, { code: String(event.id) })
    expect(list.kind).toBe('event')
    expect(list.kind === 'event' && list.rows.map((row) => row.id)).toContain(
      String(registration.id),
    )
    expect((await open(desk, { code })).kind).toBe('checkIn')
    expect((await open(desk, { code, view: 'ticket' })).kind).toBe('ticket')

    // The owner sees their ticket; a guest's link opens it with no session.
    expect(await open(member, { code })).toMatchObject({
      kind: 'ticket',
      owner: true,
    })
    const key = computeTicketLinkKey(payload.secret, code)
    expect(await open(null, { code, key })).toMatchObject({
      kind: 'ticket',
      owner: false,
    })

    // Anyone else, a wrong key, or an event id outside the desk: nothing.
    const stranger = await createUser([])
    await expect(open(stranger, { code })).rejects.toMatchObject(notFound)
    await expect(
      open(null, { code, key: `${key.slice(0, -1)}x` }),
    ).rejects.toMatchObject(notFound)
    await expect(
      open(member, { code: String(event.id) }),
    ).rejects.toMatchObject(notFound)
  })

  it('opens a ticket by a code and a link made before the secret was rotated', async () => {
    const event = await createEvent({ capacity: 5 })
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    const code = computeTicketCode('the-secret-before', registration.id)
    const key = computeTicketLinkKey('the-secret-before', code)
    const open = async () =>
      getCheckIn(await createPayloadRequest({ payload }), { code, key })
    await expect(open()).rejects.toMatchObject({ status: 404 })
    expect(
      await withPreviousSecret('the-secret-before', async () => ({
        found: (await resolveTicketCode(payload, code))?.id,
        opened: (await open()).kind,
      })),
    ).toEqual({ found: registration.id, opened: 'ticket' })
    // The mail's cancel key cancels it too.
    expect(
      await withPreviousSecret(
        'the-secret-before',
        async () =>
          (
            await call(cancelVisitorRegistrationEndpoint, {
              body: null,
              query: { key: computeTicketCancelKey('the-secret-before', code) },
              routeParams: { id: String(registration.id) },
              user: null,
            })
          ).status,
      ),
    ).toBe(200)
  })

  it('checks people in per session, a row each, and reads the status off the rows', async () => {
    const event = await createEvent({ capacity: 5 })
    const [day1, day2] = sessionIds(event)
    const member = await createUser([])
    const registration = await register(member, event, { size: 2 })
    const guests = (registration.party ?? []).map((row) => String(row.id))
    const routeParams = { id: String(registration.id) }

    // Only staff; only a session the registration attends; only its names.
    expect(
      (
        await call(checkInEndpoint, {
          body: { attendees: [REGISTRANT], session: day1 },
          routeParams,
          user: member,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await call(checkInEndpoint, {
          body: { attendees: [REGISTRANT], session: 'elsewhere' },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call(checkInEndpoint, {
          body: { attendees: ['nobody'], session: day1 },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(400)

    // The registrant and one guest arrive; the same scan again adds nothing.
    const first = await call(checkInEndpoint, {
      body: { attendees: [REGISTRANT, guests[0]], session: day1 },
      routeParams,
      user: desk,
    })
    expect(first.status).toBe(200)
    // The desk is answered with its own view, which names no account.
    expectNoAccount(first.body)
    expect(first.body.status).toBe('attended')
    expect(first.body.checkIns).toHaveLength(2)
    expect(first.body.checkIns[0]).toMatchObject({
      attendee: REGISTRANT,
      session: day1,
    })
    expect(first.body.checkIns[1]).toMatchObject({
      attendee: guests[0],
      session: day1,
    })
    const ticked = (await storedRegistration(registration.id)).checkIns ?? []
    expect(ticked[0]).toMatchObject({
      name: 'Int Member',
      partyMember: null,
      session: day1,
    })
    expect(ticked[1]).toMatchObject({
      name: 'Guest 1',
      partyMember: guests[0],
      session: day1,
    })
    expect(
      ticked.map((row) =>
        typeof row.by === 'object' && row.by ? row.by.id : row.by,
      ),
    ).toEqual([desk.id, desk.id])
    const again = await call(checkInEndpoint, {
      body: { attendees: [REGISTRANT, guests[0]], session: day1 },
      routeParams,
      user: desk,
    })
    expect(again.body.checkIns).toHaveLength(2)

    // The late guest, then the second day: a row per person per session.
    const late = await call(checkInEndpoint, {
      body: { attendees: [guests[1]], session: day1 },
      routeParams,
      user: desk,
    })
    expect(late.body.checkIns).toHaveLength(3)
    const nextDay = await call(checkInEndpoint, {
      body: { attendees: [REGISTRANT], session: day2 },
      routeParams,
      user: desk,
    })
    expect(nextDay.body.checkIns).toHaveLength(4)

    // A member cannot write the rows; a hand-set status changes nothing.
    const asMember = { overrideAccess: false, user: member as never }
    const tampered = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { checkIns: [] } as never,
      ...asMember,
    })
    expect(tampered.checkIns).toHaveLength(4)

    // Undo down to nothing: the status falls back to confirmed; an
    // `attended` written by hand without a row does not stand. The guest,
    // at the desk, is not mailed a confirmation again.
    await deliverQueuedMail(payload)
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-undo-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    let remaining = nextDay.body.checkIns as { id: string }[]
    for (const row of remaining) {
      const undone = await call(undoCheckInEndpoint, {
        body: {},
        routeParams: { ...routeParams, checkInId: row.id },
        user: desk,
      })
      expect(undone.status).toBe(200)
      expectNoAccount(undone.body)
      remaining = undone.body.checkIns
    }
    expect(remaining).toHaveLength(0)
    try {
      expect(await mailTo(sinkDir, member.email)).toEqual([])
    } finally {
      mail.sink = previousSink
    }
    const reverted = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(reverted.status).toBe('confirmed')
    const byHand = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'attended' } as never,
      // By hand in the admin, which is not the desk's: whoever looks after
      // bookings may try, and the status is read off the rows all the same.
      user: admin as never,
      overrideAccess: true,
    })
    expect(byHand.status).toBe('confirmed')
    expect(
      (
        await call(undoCheckInEndpoint, {
          body: {},
          routeParams: { ...routeParams, checkInId: 'gone' },
          user: desk,
        })
      ).status,
    ).toBe(404)

    // A registration that holds no seat is refused with its status.
    const full = await createEvent({ capacity: 1 })
    await register(await createUser([]), full)
    const waitlisted = await register(await createUser([]), full)
    expect(waitlisted.status).toBe('waitlisted')
    const refused = await call(checkInEndpoint, {
      body: { attendees: [REGISTRANT], session: sessionIds(full)[0] },
      routeParams: { id: String(waitlisted.id) },
      user: desk,
    })
    expect(refused.status).toBe(409)
    expect(refused.message).toMatch(/waitlisted/)
  })

  it('takes turns when two desks act on one registration at once', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 1300 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const [day1] = sessionIds(priced)
    const member = await createUser([])
    const registration = await register(member, priced, { size: 3 })
    const guests = (registration.party ?? []).map((row) => String(row.id))
    const routeParams = { id: String(registration.id) }

    // A party of four arriving at two doors, each half paying its share:
    // every entry and every name is kept.
    const answers = await Promise.all([
      call(checkInPaymentEndpoint, {
        body: { amount: 1000, method: 'cash' },
        routeParams,
        user: desk,
      }),
      call(checkInPaymentEndpoint, {
        body: { amount: 1500, method: 'cash' },
        routeParams,
        user: desk,
      }),
      call(checkInEndpoint, {
        body: { attendees: [REGISTRANT, guests[0]], session: day1 },
        routeParams,
        user: desk,
      }),
      call(checkInEndpoint, {
        body: { attendees: [guests[1], guests[2]], session: day1 },
        routeParams,
        user: desk,
      }),
    ])
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200])
    const after = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.payment?.amountPaid).toBe(2500)
    expect(after.payment?.entries).toHaveLength(2)
    expect(after.checkIns).toHaveLength(4)
  })

  it('records money taken at the desk, up to what is owing', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 1200 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    const registration = await register(member, priced, { size: 1 })
    expect(registration.payment).toMatchObject({
      amountAgreed: 4000,
      status: 'due',
    })
    const routeParams = { id: String(registration.id) }

    expect(
      (
        await call(checkInPaymentEndpoint, {
          body: { amount: 1000, method: 'cash' },
          routeParams,
          user: member,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await call(checkInPaymentEndpoint, {
          body: { amount: 1000, method: 'iou' },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call(checkInPaymentEndpoint, {
          body: { amount: 5000, method: 'cash' },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(400)

    const part = await call(checkInPaymentEndpoint, {
      body: { amount: 1000, method: 'cash' },
      routeParams,
      user: desk,
    })
    expect(part.status).toBe(200)
    expectNoAccount(part.body)
    expect(part.body.payment).toMatchObject({
      entries: [{ amount: 1000, method: 'cash' }],
      paid: 1000,
      status: 'due',
    })
    expect(
      (await storedRegistration(registration.id)).payment?.entries,
    ).toMatchObject([{ amount: 1000, method: 'cash', source: 'staff' }])
    // A desk is not offered a bank transfer, and a check needs its number.
    expect(
      (
        await call(checkInPaymentEndpoint, {
          body: { amount: 1000, method: 'bank-transfer' },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call(checkInPaymentEndpoint, {
          body: { amount: 1000, method: 'check', reference: ' ' },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(400)
    const rest = await call(checkInPaymentEndpoint, {
      body: { amount: 3000, method: 'check', reference: '00417' },
      routeParams,
      user: desk,
    })
    // A second payment is a second entry: the first keeps its method.
    expectNoAccount(rest.body)
    expect(rest.body.payment).toMatchObject({
      entries: [
        { amount: 1000, method: 'cash' },
        { amount: 3000, method: 'check', reference: '00417' },
      ],
      paid: 4000,
      status: 'paid',
    })
    const taker = (await storedRegistration(registration.id)).payment
      ?.entries?.[1]?.enteredBy
    expect(typeof taker === 'object' && taker ? taker.id : taker).toBe(desk.id)
    const onDesk = buildCheckInRegistration(
      await payload.findByID({
        collection: 'registrations',
        id: registration.id,
        depth: 1,
        overrideAccess: true,
      }),
      {
        currency: 'usd',
        fallbackLocale: 'en',
        locale: 'en',
        secret: payload.secret,
        timezone: 'UTC',
      },
    )
    expect(onDesk.payment.entries.map((entry) => entry.method)).toEqual([
      'cash',
      'check',
    ])
    expect(
      (
        await call(checkInPaymentEndpoint, {
          body: { amount: 1, method: 'cash' },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(409)

    // A registration cancelled and taken again keeps its ledger.
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { status: 'cancelled' } as never,
      user: desk as never,
      overrideAccess: true,
    })
    const again = await register(member, priced, { size: 1 })
    expect(again.id).toBe(registration.id)
    expect(again.payment).toMatchObject({ amountPaid: 4000, status: 'paid' })
    expect(again.payment?.entries).toHaveLength(2)
  })

  it('records a waiver accepted at the desk, witnessed by the desk, and for nobody without the role', async () => {
    const event = await createEvent({ capacity: 3 })
    const registration = await register(await createUser([]), event)
    const routeParams = { id: String(registration.id) }
    expect(
      (
        await call(checkInWaiverEndpoint, {
          body: { locale: 'es' },
          routeParams,
          user: await createUser(['reservation:stay-coordinator']),
        })
      ).status,
    ).toBe(403)
    const recorded = await call(checkInWaiverEndpoint, {
      body: { locale: 'es' },
      routeParams,
      user: desk,
    })
    expect(recorded.status).toBe(200)
    expectNoAccount(recorded.body)
    expect(recorded.body.waiver).toMatchObject({ locale: 'es' })
    expect((await storedRegistration(registration.id)).waiver).toMatchObject({
      accepted: true,
      locale: 'es',
    })
  })

  it('registers a walk-in as a hosted guest whatever account they hold, the waiver witnessed by staff', async () => {
    const event = await createEvent({ capacity: 2 })
    const body = {
      eventId: event.id,
      guest: {
        email: 'Walk.In@example.test',
        name: 'Walk In',
        phone: '(312) 555-0134',
      },
      locale: 'es',
      party: [{ ageGroup: 'adult', name: 'Plus One' }],
      sessionIds: sessionIds(event),
    }
    expect(
      (await call(walkInEndpoint, { body, user: await createUser([]) })).status,
    ).toBe(403)
    expect(
      (
        await call(walkInEndpoint, {
          body: { ...body, guest: { name: '' } },
          user: admin,
        })
      ).status,
    ).toBe(400)

    // A walk-in is the desk's job: the role with no admin panel does it, and
    // neither a coordinator nor someone who sets events up and nothing else.
    const desk = await createUser(['reservation:check-in'])
    expect(
      (
        await call(walkInEndpoint, {
          body,
          user: await createUser(['reservation:stay-coordinator']),
        })
      ).status,
    ).toBe(403)
    // A number that is not one is refused, naming why.
    const misdialed = await call(walkInEndpoint, {
      body: { ...body, guest: { ...body.guest, phone: '555' } },
      user: desk,
    })
    expect(misdialed.refusal?.key).toBe('reservation.refusals.phoneInvalid')
    const hosted = await call(walkInEndpoint, { body, user: desk })
    expect(hosted.status).toBe(201)
    // The desk's view: the guest's name and how to reach them, the code
    // that opens the screen, and nobody's account.
    expectNoAccount(hosted.body)
    expect(hosted.body).toMatchObject({
      email: 'walk.in@example.test',
      hosted: true,
      name: 'Walk In',
      phone: '+13125550134',
      status: 'confirmed',
      waiver: { locale: 'es' },
    })
    expect(hosted.body.code).toMatch(/^RSV-/)
    expect(hosted.body.checkInCode).toMatch(/^[A-Z2-9]{6}$/)
    const walkedIn = await storedRegistration(hosted.body.id)
    expect(walkedIn).toMatchObject({
      customer: null,
      guest: {
        email: 'walk.in@example.test',
        name: 'Walk In',
        phone: '+13125550134',
      },
      guestCount: 2,
      waiver: { accepted: true, locale: 'es' },
    })
    expect(walkedIn.waiver?.acceptedBy).toBe(desk.id)
    expect(walkedIn.bookedBy).toBe(desk.id)

    // The desk cannot look a member up, so it never names an account: a
    // member's id sent with the walk-in is not read, and the walk-in is a
    // guest whatever account they hold. Waitlisted when the hall is full,
    // for the desk to approve with a reason if it can take them.
    const member = await createUser([])
    const named = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        memberId: member.id,
        sessionIds: sessionIds(event),
      },
      user: desk,
    })
    expect(named.status).toBe(400)
    const waiting = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        guest: { email: member.email, name: 'Known Member' },
        memberId: member.id,
        sessionIds: sessionIds(event),
      },
      user: desk,
    })
    expect(waiting.status).toBe(201)
    expectNoAccount(waiting.body)
    expect(waiting.body.status).toBe('waitlisted')
    expect(waiting.body.hosted).toBe(true)
    expect(
      (await storedRegistration(waiting.body.id)).customer ?? null,
    ).toBeNull()
  })

  it('becomes the member’s at profile’s sweep when its address is one they have verified, and stays a guest’s otherwise', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2950 })
    const desk = await createUser(['reservation:check-in'])
    const verified = async () => {
      const user = await createUser([])
      await payload.update({
        collection: 'users',
        id: user.id,
        data: { emailVerified: true } as never,
        overrideAccess: true,
      })
      return user
    }
    const walkIn = async (
      guest: { email: string; name: string },
      at: { id: number | string } = event,
    ) => {
      const answer = await call(walkInEndpoint, {
        body: {
          eventId: at.id,
          guest,
          party: [],
          sessionIds: sessionIds(at as never),
        },
        user: desk,
      })
      expect(answer.status).toBe(201)
      return answer.body as { id: number | string; name: string }
    }

    // The desk is told nothing of whose an address is: the walk-in is the
    // guest it typed until profile's sweep links it.
    const member = await verified()
    const theirs = await walkIn({
      email: member.email.toUpperCase(),
      name: 'Known Member',
    })
    expect(theirs.name).toBe('Known Member')
    expect((await storedRegistration(theirs.id)).customer ?? null).toBeNull()
    await sweep()
    expect((await storedRegistration(theirs.id)).customer).toBe(member.id)

    // Another address the member has verified counts as their primary does.
    const second = `second-${stamp}-${crypto.randomUUID()}@example.test`
    const rows = (
      (await payload.findByID({
        collection: 'users',
        id: member.id,
        depth: 0,
        overrideAccess: true,
      })) as { emails?: { address: string; isPrimary?: boolean }[] }
    ).emails
    await payload.update({
      collection: 'users',
      id: member.id,
      data: {
        emails: [...(rows ?? []), { address: second, isPrimary: false }],
      } as never,
      overrideAccess: true,
    })
    const other = await createEvent({ capacity: 5, startInHours: 2960 })
    const bySecond = await walkIn(
      { email: second, name: 'Known Member' },
      other,
    )
    await sweep()
    expect((await storedRegistration(bySecond.id)).customer).toBe(member.id)

    // An address not yet verified links nothing.
    const unverified = await createUser([])
    const notYet = await walkIn({ email: unverified.email, name: 'Not Yet' })
    await sweep()
    expect((await storedRegistration(notYet.id)).customer ?? null).toBeNull()

    // A member holds one registration per event: one who already holds
    // this event's keeps the walk-in as a guest's.
    const holder = await verified()
    const held = await register(holder, event)
    const twice = await walkIn({ email: holder.email, name: 'Twice' })
    await sweep()
    expect((await storedRegistration(twice.id)).customer ?? null).toBeNull()
    expect((await storedRegistration(held.id)).customer).toBe(holder.id)
  })

  it('takes a panel save of a walk-in an account has claimed, and drops its guest', async () => {
    // The sweep links in the database and leaves the guest; the panel then
    // sends the whole document back, the guest's empty rows as the form
    // has them, not as stored.
    const event = await createEvent({ capacity: 5, startInHours: 2975 })
    const desk = await createUser(['reservation:check-in'])
    const member = await createUser([])
    const walkedIn = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        guest: { email: member.email, name: 'Panel Saved' },
        party: [],
        sessionIds: sessionIds(event),
      },
      user: desk,
    })
    expect(walkedIn.status).toBe(201)
    await payload.db.updateOne({
      collection: 'registrations',
      data: { customer: member.id },
      id: walkedIn.body.id,
    })
    const stored = JSON.parse(
      JSON.stringify(await storedRegistration(walkedIn.body.id)),
    ) as Record<string, unknown> & { guest: Record<string, unknown> }
    const { address: _dropped, ...guest } = stored.guest
    const saved = await payload.update({
      collection: 'registrations',
      data: { ...stored, guest: { ...guest, notes: '', phone: '' } } as never,
      depth: 0,
      id: walkedIn.body.id,
      overrideAccess: true,
    })
    expect(saved.customer).toBe(member.id)
    expect(saved.guest?.name ?? null).toBeNull()
  })

  it('links one of two walk-ins for an event to the account that verifies their address, and keeps the verification', async () => {
    // The desk takes two walk-ins naming one address for one event; a member
    // holds one registration per event, so the claim links the first, and
    // the second staying a guest's must not undo the verification. Better
    // Auth verifies with this Local API update.
    const event = await createEvent({ capacity: 5, startInHours: 2970 })
    const desk = await createUser(['reservation:check-in'])
    const account = await createUser([])
    for (const name of ['First walk-in', 'Second walk-in']) {
      const answer = await call(walkInEndpoint, {
        body: {
          eventId: event.id,
          guest: { email: account.email, name },
          party: [],
          sessionIds: sessionIds(event),
        },
        user: desk,
      })
      expect(answer.status).toBe(201)
    }

    await payload.update({
      collection: 'users',
      id: account.id,
      data: { emailVerified: true } as never,
      overrideAccess: true,
    })
    const stored = (await payload.findByID({
      collection: 'users',
      id: account.id,
      depth: 0,
      overrideAccess: true,
    })) as { emailVerified?: boolean }
    expect(stored.emailVerified).toBe(true)
    await sweep()
    const theirs = await payload.count({
      collection: 'registrations',
      overrideAccess: true,
      where: {
        and: [
          { event: { equals: event.id } },
          { customer: { equals: account.id } },
        ],
      },
    })
    expect(theirs.totalDocs).toBe(1)
  })
})

describe('changing a registration', () => {
  it('prices a registration by the sessions it holds, and re-prices it when they change', async () => {
    const event = await createEvent({
      capacity: 5,
      sessions: 3,
      startInHours: 1400,
    })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person-per-session',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const [day1, day2, day3] = sessionIds(priced)
    const member = await createUser([])
    // Two people at one day of three: $10 × 2 × 1.
    const registration = await register(member, priced, {
      ids: [day1!],
      size: 1,
    })
    expect(registration.payment?.amountAgreed).toBe(2000)

    // The other two days added: $10 × 2 × 3.
    const wider = await call(changeRegistrationEndpoint, {
      body: { sessionIds: [day1, day2, day3] },
      routeParams: { id: String(registration.id) },
      user: member,
    })
    expect(wider.status).toBe(200)
    expect(wider.body.payment).toMatchObject({ amountAgreed: 6000 })
  })

  it('re-places the sessions and the party under capacity, re-quotes, and refuses a member who does not fit', async () => {
    const event = await createEvent({ capacity: 3, startInHours: 1300 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const [day1, day2] = sessionIds(priced)
    const member = await createUser([])
    const registration = await register(member, priced, {
      ids: [day1!],
      size: 1,
    })
    expect(registration.payment?.amountAgreed).toBe(2000)
    const routeParams = { id: String(registration.id) }

    // Nothing to change, an unknown session, and the other member's registration.
    expect(
      (
        await call(changeRegistrationEndpoint, {
          body: {},
          routeParams,
          user: member,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call(changeRegistrationEndpoint, {
          body: { sessionIds: ['nowhere'] },
          routeParams,
          user: member,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await call(changeRegistrationEndpoint, {
          body: { party: [] },
          routeParams,
          user: await createUser([]),
        })
      ).status,
    ).toBe(404)

    // The second day added, one guest more: fits, re-quoted for three.
    const [existing] = registration.party ?? []
    const wider = await call(changeRegistrationEndpoint, {
      body: {
        party: [
          { ageGroup: 'adult', id: existing!.id, name: 'Guest 1 renamed' },
          { ageGroup: 'minor', name: 'Guest 2' },
        ],
        sessionIds: [day1, day2],
      },
      routeParams,
      user: member,
    })
    expect(wider.status).toBe(200)
    expect(wider.body.guestCount).toBe(3)
    expect(
      wider.body.sessions.map((s: { session: string }) => s.session),
    ).toEqual([day1, day2])
    expect(wider.body.party[0]).toMatchObject({
      id: existing!.id,
      name: 'Guest 1 renamed',
    })
    expect(wider.body.payment).toMatchObject({
      amountAgreed: 3000,
      status: 'due',
    })
    // Staff's reasons are never the member's to read.
    expect(wider.body.overrideReason).toBeUndefined()

    // A fourth person does not fit three seats: the member is refused;
    // the desk (an author) is refused too; an editor goes over with a reason.
    const fourth = [
      ...wider.body.party.map(
        (row: { ageGroup: string; id: string; name: string }) => ({
          ageGroup: row.ageGroup,
          id: row.id,
          name: row.name,
        }),
      ),
      { ageGroup: 'adult', name: 'Guest 3' },
    ]
    const refused = await call(changeRegistrationEndpoint, {
      body: { party: fourth },
      routeParams,
      user: member,
    })
    expect(refused.status).toBe(409)
    expect(refused.message).toBe(FULL_FOR_MEMBER)
    const desk = await call(changeRegistrationEndpoint, {
      body: { party: fourth, reason: 'They are family' },
      routeParams,
      user: await createUser(['reservation:check-in']),
    })
    expect(desk.status).toBe(403)
    expect(desk.message).toBe(FULL_FOR_CHECK_IN)
    expect(
      (
        await call(changeRegistrationEndpoint, {
          body: { party: fourth },
          routeParams,
          user: admin,
        })
      ).status,
    ).toBe(400)
    const forced = await call(changeRegistrationEndpoint, {
      body: { party: fourth, reason: 'They are family; chairs added.' },
      routeParams,
      user: admin,
    })
    expect(forced.status).toBe(200)
    expect(forced.body.guestCount).toBe(4)
    expect(forced.body.overrideReason).toBe('They are family; chairs added.')
    expect(forced.body.payment.amountAgreed).toBe(4000)

    // The record itself refuses hand edits of both fields, for staff too.
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { sessions: wider.body.sessions.slice(0, 1) } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/change action/)
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { party: party(1) } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/change action/)
  })

  it('refuses moving a registration to another event by editing the record', async () => {
    const from = await createEvent({ capacity: 1, startInHours: 1302 })
    const to = await createEvent({ capacity: 1, startInHours: 1304 })
    const registration = await register(await createUser([]), from)
    const bookings = await createUser(['reservation:bookings'])

    // Its sessions are the first event's, and its seat is counted there:
    // moved by hand, it would free that seat without letting the first
    // event's waitlist in, and sit in the second uncounted.
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { event: to.id } as never,
        user: bookings as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow(/stays with its event/)
    const stored = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stored.event).toBe(from.id)

    // A save that sends the same event back, as the admin form does, passes.
    const saved = await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { event: from.id } as never,
      depth: 0,
      user: bookings as never,
      overrideAccess: false,
    })
    expect(saved.event).toBe(from.id)
  })

  it('keeps the agreed amount when the price changed, and prices a person added at the price of the day', async () => {
    const event = await createEvent({ capacity: 9, startInHours: 1310 })
    const priceAt = async (amount: number) =>
      (await payload.update({
        collection: 'events',
        id: event.id,
        data: {
          pricing: {
            amount,
            currency: 'usd',
            mode: 'fixed',
            unit: 'per-person',
          },
        } as never,
        depth: 0,
        overrideAccess: true,
      })) as Event
    const priced = await priceAt(5000)
    const member = await createUser([])
    const registration = await register(member, priced, { size: 1 })
    expect(registration.payment?.amountAgreed).toBe(10000)
    await priceAt(8000)
    const [guest] = registration.party ?? []
    const change = (party: unknown[]) =>
      call(changeRegistrationEndpoint, {
        body: { party },
        routeParams: { id: String(registration.id) },
        user: member,
      })

    // A name fixed: the two booked keep their $50.
    const renamed = await change([
      { ageGroup: 'adult', id: guest!.id, name: 'Guest One' },
    ])
    expect(renamed.status).toBe(200)
    expect(renamed.body.payment.amountAgreed).toBe(10000)

    // A third person pays today's $80.
    const grown = await change([
      { ageGroup: 'adult', id: guest!.id, name: 'Guest One' },
      { ageGroup: 'adult', name: 'Guest Two' },
    ])
    expect(grown.body.payment.amountAgreed).toBe(18000)

    // A registration booked free and priced later can be paid.
    const free = await createEvent({ capacity: 9, startInHours: 1320 })
    const visitor = await createUser([])
    const unpriced = await register(visitor, free)
    expect(unpriced.payment?.settlement ?? null).toBeNull()
    await payload.update({
      collection: 'events',
      id: free.id,
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const added = await call(changeRegistrationEndpoint, {
      body: { party: party(1) },
      routeParams: { id: String(unpriced.id) },
      user: visitor,
    })
    expect(added.body.payment).toMatchObject({
      amountAgreed: 1000,
      settlement: 'on-arrival',
    })
  })

  it('lets the waitlist in when a change takes fewer seats with the same head count', async () => {
    const event = (await payload.update({
      collection: 'events',
      id: (await createEvent({ capacity: 2, sessions: 1, startInHours: 1330 }))
        .id,
      data: { party: { countMinors: false } } as never,
      depth: 0,
      overrideAccess: true,
    })) as Event
    const member = await createUser([])
    const held = await register(member, event, { size: 1 })
    const waiting = await register(await createUser([]), event)
    expect(waiting.status).toBe('waitlisted')

    const [guest] = held.party ?? []
    const changed = await call(changeRegistrationEndpoint, {
      body: { party: [{ ageGroup: 'minor', id: guest!.id, name: 'Guest 1' }] },
      routeParams: { id: String(held.id) },
      user: member,
    })
    expect(changed.status).toBe(200)
    expect(
      ((await storedRegistration(waiting.id)) as Registration).status,
    ).toBe('confirmed')
  })

  it("opens a session's check-in its window before the start: the site's hour, or the event's own", async () => {
    const atDesk = await createPayloadRequest({ user: admin as never, payload })
    const tryIn = (event: Event, registration: { id: number | string }) =>
      checkInAttendees({
        attendeeIds: [REGISTRANT],
        id: registration.id,
        req: atDesk,
        sessionId: sessionIds(event)[0]!,
      })

    // Two hours ahead, with the site's hour: not yet, and the refusal says
    // how long before the start it opens.
    const soon = await createEvent({
      checkInOpensMinutesBefore: null,
      sessions: 1,
      startInHours: 2,
    })
    const early = await register(await createUser([]), soon)
    await expect(tryIn(soon, early)).rejects.toMatchObject({
      data: {
        refusal: {
          key: 'reservation.refusals.checkIn.notOpenYet',
          values: { minutes: 60 },
        },
      },
      status: 409,
    })

    // Half an hour ahead, it is open.
    const near = await createEvent({
      checkInOpensMinutesBefore: null,
      sessions: 1,
      startInHours: 0.5,
    })
    const inTime = await register(await createUser([]), near)
    expect((await tryIn(near, inTime)).checkIns).toHaveLength(1)

    // An event's own window opens it earlier.
    const wide = await createEvent({
      checkInOpensMinutesBefore: 180,
      sessions: 1,
      startInHours: 2,
    })
    const ahead = await register(await createUser([]), wide)
    expect((await tryIn(wide, ahead)).checkIns).toHaveLength(1)
  })

  it('frees seats for the waitlist when a registration shrinks, and keeps a checked-in name', async () => {
    const event = await createEvent({ capacity: 2 })
    const [day1, day2] = sessionIds(event)
    const first = await createUser([])
    const second = await createUser([])
    const held = await register(first, event, { size: 1 })
    const waiting = await register(second, event)
    expect(waiting.status).toBe('waitlisted')

    // A guest checked in for day 1 cannot be dropped, nor can day 1.
    await checkInAttendees({
      attendeeIds: [REGISTRANT, String(held.party![0]!.id)],
      id: held.id,
      req: await createPayloadRequest({ user: admin as never, payload }),
      sessionId: day1!,
    })
    const stranded = await call(changeRegistrationEndpoint, {
      body: { party: [] },
      routeParams: { id: String(held.id) },
      user: first,
    })
    expect(stranded.status).toBe(409)
    expect(stranded.message).toMatch(/already checked in/)
    expect(
      (
        await call(changeRegistrationEndpoint, {
          body: { sessionIds: [day2] },
          routeParams: { id: String(held.id) },
          user: first,
        })
      ).status,
    ).toBe(409)

    // Dropping day 2 frees two seats there; the waitlist still needs both
    // days, so it stays. Dropping the guest after undoing their check-in
    // frees a seat on day 1 too, and the waitlisted one fits.
    const narrower = await call(changeRegistrationEndpoint, {
      body: { sessionIds: [day1] },
      routeParams: { id: String(held.id) },
      user: first,
    })
    expect(narrower.status).toBe(200)
    expect(narrower.body.status).toBe('attended')
    expect(
      (
        await payload.findByID({
          collection: 'registrations',
          id: waiting.id,
          depth: 0,
          overrideAccess: true,
        })
      ).status,
    ).toBe('waitlisted')
    const rows = narrower.body.checkIns as {
      id: string
      partyMember: null | string
    }[]
    const guestRow = rows.find((row) => row.partyMember)!
    await payload.update({
      collection: 'registrations',
      id: held.id,
      data: { checkIns: rows.filter((row) => row.id !== guestRow.id) } as never,
      overrideAccess: true,
    })
    const alone = await call(changeRegistrationEndpoint, {
      body: { party: [] },
      routeParams: { id: String(held.id) },
      user: first,
    })
    expect(alone.status).toBe(200)
    expect(alone.body.guestCount).toBe(1)
    const promoted = await payload.findByID({
      collection: 'registrations',
      id: waiting.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(promoted.status).toBe('confirmed')
    expect(promoted.overrideReason).toMatch(/changed registration/)
  })

  it('tells staff what is owed back when its guest makes a paid registration smaller', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 1500 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    const paidFor = await register(member, priced, { size: 3 })
    const unpaid = await register(await createUser([]), priced, { size: 1 })
    expect(paidFor.payment?.amountAgreed).toBe(10000)
    await payload.update({
      collection: 'registrations',
      id: paidFor.id,
      data: {
        payment: {
          entries: [{ amount: 10000, method: 'zelle', reference: 'Z-16' }],
        },
      } as never,
      overrideAccess: true,
      user: admin as never,
    })

    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-owed-back-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    await deliverQueuedMail(payload)
    mail.sink = sinkDir
    try {
      // Four people paid for, two kept: $50 owed, $100 held.
      const kept = (paidFor.party ?? []).slice(0, 1).map((row) => ({
        ageGroup: row.ageGroup,
        id: String(row.id),
        name: row.name ?? '',
      }))
      const smaller = await call(changeRegistrationEndpoint, {
        body: { party: kept },
        routeParams: { id: String(paidFor.id) },
        user: member,
      })
      expect(smaller.status).toBe(200)
      expect(smaller.body.payment).toMatchObject({ amountAgreed: 5000 })
      expect((await storedRegistration(paidFor.id)).payment).toMatchObject({
        amountPaid: 10000,
        status: 'paid',
      })
      const owed = (await mailTo(sinkDir, admin.email)).filter((told) =>
        told.subject.startsWith('Money owed back'),
      )
      expect(owed).toHaveLength(1)
      expect(owed[0]!.subject).toContain(priced.title)
      expect(owed[0]!.text).toContain('$100.00')
      expect(owed[0]!.text).toContain('$50.00')
      expect(owed[0]!.text).toContain('The guest')

      // An unpaid registration made smaller owes nobody anything.
      const alone = await call(changeRegistrationEndpoint, {
        body: { party: [] },
        routeParams: { id: String(unpaid.id) },
        user: admin,
      })
      expect(alone.status).toBe(200)
      expect(
        (await mailTo(sinkDir, admin.email)).filter((told) =>
          told.subject.startsWith('Money owed back'),
        ),
      ).toHaveLength(1)
    } finally {
      await deliverQueuedMail(payload)
      mail.sink = previousSink
    }
  })

  it('says in the notice to staff what a cancelled registration had paid', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 1500 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const member = await createUser([])
    const registration = await register(member, priced, { size: 1 })
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: {
        payment: {
          entries: [{ amount: 3000, method: 'zelle', reference: 'Z-17' }],
        },
      } as never,
      overrideAccess: true,
      user: admin as never,
    })

    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-paid-cancel-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    await deliverQueuedMail(payload)
    mail.sink = sinkDir
    try {
      await payload.update({
        collection: 'registrations',
        id: registration.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: member as never,
      })
      const notice = (await mailTo(sinkDir, admin.email)).filter((told) =>
        told.subject.startsWith('Registration canceled'),
      )
      expect(notice).toHaveLength(1)
      expect(notice[0]!.text).toContain('$30.00')
    } finally {
      await deliverQueuedMail(payload)
      mail.sink = previousSink
    }
  })
})

describe('a party’s size', () => {
  /** The site's limit for the length of one test, put back after. */
  const underSiteLimit = async (
    largest: null | number,
    run: () => Promise<void>,
  ) => {
    const options = getReservationOptions(payload)
    const before = options.largestParty
    options.largestParty = largest
    try {
      await run()
    } finally {
      options.largestParty = before
    }
  }

  const getRefusal = async (placing: Promise<unknown>) =>
    placing.then(
      () => null,
      (error: { data?: { refusal?: unknown }; status?: number }) => ({
        refusal: error.data?.refusal,
        status: error.status,
      }),
    )

  it('holds a visitor to ten by default, and takes no more than 100 rows from anyone', async () => {
    const event = await createEvent({ capacity: 200 })
    const visitor = await call(requestRegistrationEndpoint, {
      body: {
        eventId: event.id,
        guest: { email: `crowd-${stamp}@example.test`, name: 'Cara Crowd' },
        party: party(10),
        sessionIds: sessionIds(event),
        waiverAccepted: true,
      },
      user: null,
    })
    expect(visitor.refusal).toEqual({
      key: 'reservation.refusals.partyTooLarge',
      values: { largest: 10 },
    })
    const walkIn = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        guest: { name: 'Walk In' },
        party: party(101),
        reason: 'A school group',
        sessionIds: sessionIds(event),
      },
      user: admin,
    })
    expect(walkIn.refusal).toEqual({
      key: 'reservation.refusals.partyTooLarge',
      values: { largest: 101 },
    })
  })

  it('holds a member to the site’s limit, unless the event sets its own, and asks nothing within it', async () => {
    await underSiteLimit(3, async () => {
      const event = await createEvent({ capacity: 10 })
      // Three people, the registrant counted, fit; four do not.
      expect(
        await getRefusal(register(await createUser([]), event, { size: 3 })),
      ).toEqual({
        refusal: {
          key: 'reservation.refusals.partyTooLarge',
          values: { largest: 3 },
        },
        status: 400,
      })
      const within = await register(await createUser([]), event, { size: 2 })
      expect(within).toMatchObject({ guestCount: 3, status: 'confirmed' })
      expect(within.overrideReason ?? null).toBeNull()

      // The event's own limit stands over the site's, larger or smaller.
      const larger = await payload.update({
        collection: 'events',
        data: { largestParty: 5 } as never,
        id: event.id,
        overrideAccess: true,
      })
      expect(
        await register(await createUser([]), larger, { size: 4 }),
      ).toMatchObject({ guestCount: 5, status: 'confirmed' })
      const smaller = await payload.update({
        collection: 'events',
        data: { largestParty: 1 } as never,
        id: event.id,
        overrideAccess: true,
      })
      expect(
        (await getRefusal(register(await createUser([]), smaller, { size: 1 })))
          ?.refusal,
      ).toEqual({
        key: 'reservation.refusals.partyTooLarge',
        values: { largest: 1 },
      })
    })

    // No limit anywhere: a party is held by capacity alone.
    await underSiteLimit(null, async () => {
      const event = await createEvent({ capacity: 10 })
      expect(
        await register(await createUser([]), event, { size: 7 }),
      ).toMatchObject({ guestCount: 8, status: 'confirmed' })
    })
  })

  it('lets the desk register a walk-in past it with a reason, which is recorded and stamped', async () => {
    await underSiteLimit(2, async () => {
      const event = await createEvent({ capacity: 10 })
      const desk = await createUser(['reservation:check-in'])
      const body = {
        eventId: event.id,
        guest: { name: 'Large Family' },
        party: party(3),
        sessionIds: sessionIds(event),
      }
      const unexplained = await call(walkInEndpoint, { body, user: desk })
      expect(unexplained.status).toBe(400)
      expect(unexplained.refusal?.key).toBe(
        'reservation.refusals.checkIn.partyReasonNeeded',
      )
      expect(
        (
          await call(walkInEndpoint, {
            body: { ...body, reason: '   ' },
            user: desk,
          })
        ).status,
      ).toBe(400)

      const explained = await call(walkInEndpoint, {
        body: { ...body, reason: 'One family; the hall has room.' },
        user: desk,
      })
      expect(explained.status).toBe(201)
      expect(explained.body).toMatchObject({
        overrideReason: 'One family; the hall has room.',
        status: 'confirmed',
      })
      const stored = await storedRegistration(explained.body.id)
      expect(stored).toMatchObject({
        guestCount: 4,
        overrideReason: 'One family; the hall has room.',
      })
      const by = stored.override?.by
      expect(typeof by === 'object' && by ? by.id : by).toBe(desk.id)

      // Within the limit, a reason sent is not recorded: nothing went past it.
      const small = await call(walkInEndpoint, {
        body: {
          ...body,
          guest: { name: 'Small Family' },
          party: party(1),
          reason: 'Not needed',
        },
        user: desk,
      })
      expect(small.status).toBe(201)
      expect(
        (await storedRegistration(small.body.id)).overrideReason ?? null,
      ).toBeNull()
    })
  })

  it('refuses a member’s change that grows the party past it, lets the desk with a reason, and keeps what is past it', async () => {
    await underSiteLimit(3, async () => {
      const event = await createEvent({ capacity: 10 })
      const member = await createUser([])
      const registration = await register(member, event, { size: 1 })
      const routeParams = { id: String(registration.id) }
      const rows = (size: number) => [
        ...(registration.party ?? []).map((row) => ({
          ageGroup: row.ageGroup,
          id: row.id,
          name: row.name,
        })),
        ...party(size).slice(registration.party?.length ?? 0),
      ]

      // Growing to three is within it; to four is not, for the member.
      const grown = await call(changeRegistrationEndpoint, {
        body: { party: rows(2) },
        routeParams,
        user: member,
      })
      expect(grown.status).toBe(200)
      expect(grown.body.guestCount).toBe(3)
      const past = await call(changeRegistrationEndpoint, {
        body: { party: rows(3) },
        routeParams,
        user: member,
      })
      expect(past.status).toBe(400)
      expect(past.refusal).toEqual({
        key: 'reservation.refusals.partyTooLarge',
        values: { largest: 3 },
      })

      // The desk that works this event goes past it with a reason.
      const desk = await createUser(['reservation:check-in'])
      const unexplained = await call(changeRegistrationEndpoint, {
        body: { party: rows(3) },
        routeParams,
        user: desk,
      })
      expect(unexplained.refusal?.key).toBe(
        'reservation.refusals.checkIn.partyReasonNeeded',
      )
      const explained = await call(changeRegistrationEndpoint, {
        body: { party: rows(3), reason: 'Their grandmother came too.' },
        routeParams,
        user: desk,
      })
      expect(explained.status).toBe(200)
      // The desk is answered with its own view: the people, not a count.
      expect(explained.body.attendees).toHaveLength(4)
      expect(explained.body.overrideReason).toBe('Their grandmother came too.')

      // A party already past it by the desk's word keeps it: the member
      // renames a guest without being refused.
      const current = (await storedRegistration(registration.id)).party ?? []
      const renamed = await call(changeRegistrationEndpoint, {
        body: {
          party: current.map((row, index) => ({
            ageGroup: row.ageGroup,
            id: row.id,
            name: index === 0 ? 'Guest 1 renamed' : row.name,
          })),
        },
        routeParams,
        user: member,
      })
      expect(renamed.status).toBe(200)
      expect(renamed.body.guestCount).toBe(4)
      expect(renamed.body.overrideReason).toBeUndefined()
      expect((await storedRegistration(registration.id)).overrideReason).toBe(
        'Their grandmother came too.',
      )
    })
  })
})

describe('the desk’s reach', () => {
  // The suite's hall names every desk volunteer `createUser` makes; the
  // annex names nobody until a test names someone.
  let annex: number | string
  beforeAll(async () => {
    const location = await payload.create({
      collection: 'locations',
      data: { name: `Annex ${stamp}`, slug: `annex-${stamp}` } as never,
      overrideAccess: true,
    })
    annex = location.id
  })

  it('reaches the events at the locations the volunteer’s grant names, narrowed by an event’s own list, and every event for whoever looks after bookings', async () => {
    const desk = await createUser(['reservation:check-in'])
    const bookings = await createUser(['reservation:bookings'])
    const atHall = await createEvent({ capacity: 5 })
    const atAnnex = await createEvent({ capacity: 5, location: annex })
    const asked = (user: User, event: Event) =>
      canCheckInGuestsAt({ payload, user: user as never }, event)

    expect(await asked(desk, atHall)).toBe(true)
    // A location the grant does not name is worked by others.
    expect(await asked(desk, atAnnex)).toBe(false)
    expect(await asked(bookings, atAnnex)).toBe(true)
    expect(await asked(admin, atAnnex)).toBe(true)
    // A member holds no grant, whatever names them.
    const member = await createUser([])
    expect(await asked(member, atAnnex)).toBe(false)

    await grantAt(annex, desk)
    expect(await asked(desk, atAnnex)).toBe(true)

    // An event that names its desk team narrows it to those named; a name
    // outside the grant's locations gives nothing, and an event
    // coordinator there works it whatever the list says.
    const other = await createUser(['reservation:check-in'])
    const stranger = await createUser(['reservation:check-in'], { at: [annex] })
    const coordinator = await createUser(['reservation:event-coordinator'])
    const ownDesk = await payload.update({
      collection: 'events',
      data: { checkInStaff: [other.id, stranger.id, member.id] } as never,
      id: atHall.id,
      overrideAccess: true,
    })
    expect(await asked(other, ownDesk)).toBe(true)
    expect(await asked(desk, ownDesk)).toBe(false)
    expect(await asked(stranger, ownDesk)).toBe(false)
    expect(await asked(member, ownDesk)).toBe(false)
    expect(await asked(coordinator, ownDesk)).toBe(true)
    expect(await asked(bookings, ownDesk)).toBe(true)
    // The ids are enough, as a relationship read at depth 0 gives them.
    expect(await asked(other, ownDesk.id as never)).toBe(true)
  })

  it('refuses a desk the event it does not work: the scan, the walk-in, the ticks, the money and the waiver', async () => {
    const desk = await createUser(['reservation:check-in'])
    const event = await createEvent({ capacity: 5, location: annex })
    await payload.update({
      collection: 'events',
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      depth: 0,
      id: event.id,
      overrideAccess: true,
    })
    // The volunteer's grant names the hall, not the annex.
    const member = await createUser([])
    const registration = await register(member, priced, { size: 1 })
    const code = (await storedRegistration(registration.id)).ticketCode!
    const routeParams = { id: String(registration.id) }
    const notYours = { key: 'reservation.refusals.checkIn.notYourEvent' }

    const attempts = {
      'check-in': () =>
        call(checkInEndpoint, {
          body: { attendees: [REGISTRANT], session: sessionIds(priced)[0] },
          routeParams,
          user: desk,
        }),
      payment: () =>
        call(checkInPaymentEndpoint, {
          body: { amount: 1000, method: 'cash' },
          routeParams,
          user: desk,
        }),
      scan: () =>
        call(checkInByCodeEndpoint, {
          body: undefined,
          routeParams: { code },
          user: desk,
        }),
      waiver: () =>
        call(checkInWaiverEndpoint, {
          body: { locale: 'en' },
          routeParams,
          user: desk,
        }),
      'walk-in': () =>
        call(walkInEndpoint, {
          body: {
            eventId: priced.id,
            guest: { name: 'Walk In' },
            sessionIds: sessionIds(priced),
          },
          user: desk,
        }),
    }
    for (const [name, attempt] of Object.entries(attempts)) {
      const answer = await attempt()
      expect(answer.status, name).toBe(403)
      expect(answer.refusal, name).toEqual(notYours)
    }
    // A change by a desk that does not work the event is a stranger's: the
    // registration is not theirs to find.
    expect(
      (
        await call(changeRegistrationEndpoint, {
          body: { party: [] },
          routeParams,
          user: desk,
        })
      ).status,
    ).toBe(404)
    expect((await storedRegistration(registration.id)).checkIns ?? []).toEqual(
      [],
    )
    expect(
      (await storedRegistration(registration.id)).payment?.entries ?? [],
    ).toEqual([])

    // Granted the annex too, the same volunteer does each.
    await grantAt(annex, desk)
    for (const [name, attempt] of Object.entries(attempts)) {
      expect((await attempt()).status, name).toBeLessThan(300)
    }
  })

  it('takes no money for a registration that holds no place, and no waiver for a cancelled one', async () => {
    const desk = await createUser(['reservation:check-in'])
    const event = await createEvent({ capacity: 1 })
    await payload.update({
      collection: 'events',
      data: {
        pricing: {
          amount: 1000,
          currency: 'usd',
          mode: 'fixed',
          unit: 'per-person',
        },
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      depth: 0,
      id: event.id,
      overrideAccess: true,
    })
    const holder = await register(await createUser([]), priced)
    const waiting = await register(await createUser([]), priced)
    expect(waiting.status).toBe('waitlisted')
    const pay = (id: number | string) =>
      call(checkInPaymentEndpoint, {
        body: { amount: 1000, method: 'cash' },
        routeParams: { id: String(id) },
        user: desk,
      })

    const onWaitlist = await pay(waiting.id)
    expect(onWaitlist.status).toBe(409)
    expect(onWaitlist.refusal?.key).toBe(
      'reservation.refusals.checkIn.noMoneyHere',
    )

    await payload.update({
      collection: 'registrations',
      data: { status: 'cancelled' } as never,
      id: holder.id,
      overrideAccess: true,
      user: admin as never,
    })
    const cancelled = await pay(holder.id)
    expect(cancelled.status).toBe(409)
    expect(cancelled.refusal?.key).toBe(
      'reservation.refusals.checkIn.noMoneyHere',
    )
    const waiver = await call(checkInWaiverEndpoint, {
      body: { locale: 'en' },
      routeParams: { id: String(holder.id) },
      user: desk,
    })
    expect(waiver.status).toBe(409)
    expect(waiver.refusal?.key).toBe(
      'reservation.refusals.checkIn.registrationCancelled',
    )
    expect(
      (await storedRegistration(holder.id)).payment?.entries ?? [],
    ).toEqual([])

    // The place the cancellation freed went to the waitlist, which pays.
    expect((await storedRegistration(waiting.id)).status).toBe('confirmed')
    expect((await pay(waiting.id)).status).toBe(200)
  })
})

describe('a registration paid through the payments inbox', () => {
  let serial = 0
  const arrive = async (
    payment: Partial<IncomingPaymentInput> & { amount: number },
  ) => {
    serial += 1
    const { created } = await recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          currency: 'usd',
          key: `${stamp}-${serial}`,
          method: 'zelle',
          receivedAt: new Date().toISOString(),
          ...payment,
        },
      ],
      source: 'test',
    })
    return (await payload.findByID({
      collection: 'incoming-payments' as never,
      id: created[0]!,
      depth: 0,
      overrideAccess: true,
    })) as unknown as IncomingPaymentRow & { status: string }
  }
  const pricedEvent = async () => {
    const event = await createEvent({ capacity: 10, startInHours: 2600 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'on-arrival',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    return payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
  }
  const pair = async (name: string, member: User) =>
    payload.create({
      collection: 'payer-pairings' as never,
      data: {
        identity: `zelle:${name.toLowerCase()}`,
        label: name,
        member: member.id,
      } as never,
      overrideAccess: true,
    })

  it('keeps the money a desk takes while the inbox settles the same registration', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const desk = await createUser(['reservation:check-in'])
    const registration = await register(member, event, { size: 1 })
    const payment = await arrive({ amount: 2000, reference: '30761847297' })
    const req = await createPayloadRequest({ user: admin as never, payload })

    const [settled, taken] = await Promise.all([
      allocateIncomingPayment({
        id: payment.id,
        member: member.id,
        parts: [
          {
            amount: 2000,
            doc: String(registration.id),
            kind: 'settle',
            target: REGISTRATIONS_TARGET,
          },
        ],
        payload,
        req,
      }).then(() => 'settled'),
      call(checkInPaymentEndpoint, {
        body: { amount: 1000, method: 'cash' },
        routeParams: { id: String(registration.id) },
        user: desk,
      }),
    ])
    expect(settled).toBe('settled')
    expect(taken.status).toBe(200)
    const after = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.payment?.amountPaid).toBe(3000)
    expect(after.payment?.entries?.map((entry) => entry.source).sort()).toEqual(
      ['inbox', 'staff'],
    )
  })

  it('⚠️ never offers or settles a booking in another currency', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    await pair(`PAYER ${stamp} EURO`, member)
    const req = await createPayloadRequest({ user: admin as never, payload })
    const payment = await arrive({
      amount: 5000,
      currency: 'eur',
      payer: { name: `Payer ${stamp} Euro` },
    })
    const offer = await suggestAllocations({ payload, payment, req })
    expect(
      offer.candidates.filter(
        (candidate) => candidate.target === REGISTRATIONS_TARGET,
      ),
    ).toEqual([])
    await expect(
      allocateIncomingPayment({
        id: payment.id,
        member: member.id,
        parts: [
          {
            amount: 5000,
            doc: String(registration.id),
            kind: 'settle',
            target: REGISTRATIONS_TARGET,
          },
        ],
        payload,
        req,
      }),
    ).rejects.toThrow(/in EUR; the booking is in USD/)
  })

  it('settles what a known member owes, as one more ledger entry', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    expect(registration.payment).toMatchObject({
      amountAgreed: 5000,
      status: 'due',
    })
    await pair(`PAYER ${stamp} ONE`, member)
    const req = await createPayloadRequest({ user: admin as never, payload })

    const payment = await arrive({
      amount: 5000,
      payer: { name: `Payer ${stamp}  One` },
      reference: '30761847296',
    })
    expect(payment.status).toBe('suggested')
    const offer = await suggestAllocations({ payload, payment, req })
    expect(offer).toMatchObject({ member: member.id, via: 'pairing' })
    expect(offer.candidates).toEqual([
      expect.objectContaining({
        amount: 5000,
        doc: String(registration.id),
        kind: 'settle',
        owing: 5000,
        target: REGISTRATIONS_TARGET,
        why: 'member',
      }),
    ])

    await allocateIncomingPayment({
      id: payment.id,
      member: member.id,
      parts: [
        {
          amount: 5000,
          doc: String(registration.id),
          kind: 'settle',
          target: REGISTRATIONS_TARGET,
        },
      ],
      payload,
      req,
    })
    const paid = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(paid.payment).toMatchObject({ amountPaid: 5000, status: 'paid' })
    expect(paid.payment?.entries).toHaveLength(1)
    expect(paid.payment?.entries?.[0]).toMatchObject({
      amount: 5000,
      enteredBy: admin.id,
      method: 'zelle',
      reference: '30761847296',
      source: 'inbox',
    })
    const stored = await payload.findByID({
      collection: 'incoming-payments' as never,
      id: payment.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stored).toMatchObject({
      allocations: [
        expect.objectContaining({
          collection: 'registrations',
          doc: String(registration.id),
          entry: paid.payment?.entries?.[0]?.id,
        }),
      ],
      status: 'allocated',
    })
  })

  it('puts no more on a registration than it owes', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const registration = await register(member, event)
    const payment = await arrive({ amount: 4000, payer: { name: 'Anyone' } })
    await expect(
      allocateIncomingPayment({
        id: payment.id,
        parts: [
          {
            amount: 4000,
            doc: String(registration.id),
            kind: 'settle',
            target: REGISTRATIONS_TARGET,
          },
        ],
        payload,
        req: await createPayloadRequest({ user: admin as never, payload }),
      }),
    ).rejects.toThrow(/Only \$25.00 is owing/)
    // All or nothing: the registration is untouched and the payment still waits.
    const untouched = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(untouched.payment?.entries ?? []).toHaveLength(0)
  })

  it('offers a payer nobody knows the registrations whose open due is exactly the amount', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const registration = await register(member, event, { size: 6 })
    expect(registration.payment?.amountAgreed).toBe(17500)

    const payment = await arrive({
      amount: 17500,
      payer: { name: `STRANGER ${stamp}` },
    })
    expect(payment.status).toBe('suggested')
    const offer = await suggestAllocations({
      payload,
      payment,
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    expect(offer.member).toBeNull()
    // Newest first; an earlier run's registration may owe the same.
    expect(offer.candidates[0]).toMatchObject({
      doc: String(registration.id),
      kind: 'settle',
      member: member.id,
      why: 'amount',
    })
    expect(
      offer.candidates.every((candidate) => candidate.why === 'amount'),
    ).toBe(true)
  })

  it('attaches to a payment the desk already typed in, and adds nothing', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const registration = await register(member, event)
    await pair(`PAYER ${stamp} TWO`, member)
    // A volunteer saw the transfer on the payer's phone.
    const typed = await call(checkInPaymentEndpoint, {
      body: { amount: 2500, method: 'zelle' },
      routeParams: { id: String(registration.id) },
      user: admin,
    })
    expect(typed.status).toBe(200)
    const req = await createPayloadRequest({ user: admin as never, payload })

    const payment = await arrive({
      amount: 2500,
      payer: { name: `PAYER ${stamp} TWO` },
      reference: 'CTIabLZmZM1O',
    })
    const offer = await suggestAllocations({ payload, payment, req })
    // Nothing is owing any more, so attaching is all there is to offer.
    expect(offer.candidates.map(({ kind }) => kind)).toEqual(['attach'])

    await allocateIncomingPayment({
      id: payment.id,
      member: member.id,
      parts: [
        {
          amount: 2500,
          doc: String(registration.id),
          entry: offer.candidates[0]!.entry,
          kind: 'attach',
          target: REGISTRATIONS_TARGET,
        },
      ],
      payload,
      req,
    })
    const after = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.payment).toMatchObject({ amountPaid: 2500, status: 'paid' })
    expect(after.payment?.entries).toHaveLength(1)
    expect(after.payment?.entries?.[0]).toMatchObject({
      reference: 'CTIabLZmZM1O',
      source: 'staff',
    })

    // The same entry is never offered to a second payment.
    const again = await arrive({
      amount: 2500,
      payer: { name: `PAYER ${stamp} TWO` },
    })
    expect(
      (await suggestAllocations({ payload, payment: again, req })).candidates,
    ).toEqual([])
  })

  it('refuses a save from a form opened before the inbox settled it', async () => {
    const event = await pricedEvent()
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    const form = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: false,
      user: admin as never,
    })
    const payment = await arrive({ amount: 2500, reference: `stale-${stamp}` })
    await allocateIncomingPayment({
      id: payment.id,
      member: member.id,
      parts: [
        {
          amount: 2500,
          doc: String(registration.id),
          kind: 'settle',
          target: REGISTRATIONS_TARGET,
        },
      ],
      payload,
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    await expect(
      payload.update({
        collection: 'registrations',
        id: registration.id,
        data: form as never,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toMatchObject({
      message:
        'This registration changed since you opened it. Reload and try again.',
      status: 409,
    })
    const after = await payload.findByID({
      collection: 'registrations',
      id: registration.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.payment?.entries).toHaveLength(1)
    expect(after.payment?.amountPaid).toBe(2500)
  })
})

describe('a price that asks for staff confirmation', () => {
  let serial = 0
  const vouchedEvent = async (capacity: number) => {
    const event = await createEvent({ capacity, startInHours: 2800 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          requiresStaffConfirmation: true,
          settlement: 'on-arrival',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    return payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
  }
  const seatsHeld = async (event: Event) =>
    [
      ...(
        await getHeldSeats({
          event,
          payload,
          req: await createPayloadRequest({ payload }),
        })
      ).values(),
    ].reduce((most, held) => Math.max(most, held), 0)
  const statusOf = async (id: number | string) =>
    (
      await payload.findByID({
        collection: 'registrations',
        id,
        depth: 0,
        overrideAccess: true,
      })
    ).status

  it('keeps a registration waiting, holding no seat, until a person vouches for it', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-vouch-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await vouchedEvent(2)
      // Whoever may act is told: the superuser holds every job, and so is
      // told what each is told; a coordinator may not vouch, and is not.
      const superuser = await createUser(['superuser'])
      const bystander = await createUser(['reservation:stay-coordinator'])
      const first = await createUser([])
      const waiting = await register(first, event)
      expect(waiting.status).toBe('pending')
      expect(waiting.payment).toMatchObject({
        amountAgreed: 2500,
        status: 'due',
      })
      expect(await seatsHeld(event)).toBe(0)

      // The member is told it waits and how to pay; staff are told at once.
      const told = await mailTo(sinkDir, first.email)
      expect(told).toHaveLength(1)
      expect(told[0]!.subject).toContain('We have your registration')
      expect(told[0]!.text).toContain('holds no place')
      const staffTold = await mailTo(sinkDir, admin.email)
      expect(staffTold.at(-1)!.subject).toContain(
        'Registration waits for confirmation',
      )
      expect(
        (await mailTo(sinkDir, superuser.email)).at(-1)!.subject,
      ).toContain('Registration waits for confirmation')
      expect(await mailTo(sinkDir, bystander.email)).toHaveLength(0)

      // A second promise for both seats waits beside it: neither holds any.
      const second = await createUser([])
      const pair = await register(second, event, { size: 1 })
      expect(pair.status).toBe('pending')

      const routeParams = { id: String(waiting.id) }
      expect(
        (
          await call(vouchRegistrationEndpoint, {
            body: { reason: 'Phoned' },
            routeParams,
            user: first,
          })
        ).status,
      ).toBe(403)
      expect(
        (
          await call(vouchRegistrationEndpoint, {
            body: { reason: ' ' },
            routeParams,
            user: admin,
          })
        ).status,
      ).toBe(400)
      const vouched = await call(vouchRegistrationEndpoint, {
        body: { reason: 'Phoned on Tuesday; brings a check.' },
        routeParams,
        user: admin,
      })
      expect(vouched.status).toBe(200)
      expect(vouched.body.status).toBe('confirmed')
      const stored = await payload.findByID({
        collection: 'registrations',
        id: waiting.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(stored.vouch).toMatchObject({
        by: admin.id,
        reason: 'Phoned on Tuesday; brings a check.',
      })
      expect(await seatsHeld(event)).toBe(1)
      // Confirmed like any other: the ticket goes out, and it still owes.
      expect(await mailTo(sinkDir, first.email)).toHaveLength(2)
      expect(stored.payment?.status).toBe('due')

      // One seat is left and the pair needs two: the vouch counts seats.
      const full = await call(vouchRegistrationEndpoint, {
        body: { reason: 'Known to us for years.' },
        routeParams: { id: String(pair.id) },
        user: admin,
      })
      expect(full.status).toBe(409)
      expect(full.message).toMatch(/has filled/)
      expect(await statusOf(pair.id)).toBe('pending')
      const listed = await call(vouchRegistrationEndpoint, {
        body: { reason: 'Known to us for years.', waitlistIfFull: true },
        routeParams: { id: String(pair.id) },
        user: admin,
      })
      expect(listed.body.status).toBe('waitlisted')
      // Over capacity stays the approve endpoint's, knowingly.
      const approved = await call(approveRegistrationEndpoint, {
        body: { reason: 'The hall takes one more row.' },
        routeParams: { id: String(pair.id) },
        user: admin,
      })
      expect(approved.body.status).toBe('confirmed')
    } finally {
      mail.sink = previousSink
    }
  })

  it('confirms at once a booking staff make for someone, and one that owes nothing', async () => {
    const event = await vouchedEvent(5)
    const member = await createUser([])
    // The phone call and the vouch are one act. A member who phones is
    // booked as a guest from the desk, then attached to their account in
    // the panel by whoever looks after bookings: setting the member drops
    // the guest's rows, and the booking stays as it was placed.
    const byStaff = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        guest: { email: member.email, name: 'On The Phone' },
        party: [],
        sessionIds: sessionIds(event),
      },
      user: admin,
    })
    expect(byStaff.status).toBe(201)
    expect(byStaff.body.status).toBe('confirmed')
    expect((await storedRegistration(byStaff.body.id)).bookedBy).toBe(admin.id)
    const attached = await payload.update({
      collection: 'registrations',
      id: byStaff.body.id,
      data: { customer: member.id } as never,
      depth: 0,
      overrideAccess: false,
      user: admin as never,
    })
    expect(attached).toMatchObject({
      bookedBy: admin.id,
      customer: member.id,
      status: 'confirmed',
    })
    expect(attached.guest?.name ?? null).toBeNull()

    const free = await createEvent({ capacity: 5, startInHours: 2810 })
    await payload.update({
      collection: 'events',
      id: free.id,
      data: {
        pricing: { mode: 'free', requiresStaffConfirmation: true },
      } as never,
      overrideAccess: true,
    })
    const unpriced = await register(
      await createUser([]),
      await payload.findByID({
        collection: 'events',
        id: free.id,
        depth: 0,
        overrideAccess: true,
      }),
    )
    expect(unpriced.status).toBe('confirmed')
  })

  it('is confirmed by the payment that settles it, and refuses the payment when the event has filled', async () => {
    const event = await vouchedEvent(1)
    const payer = await createUser([])
    const late = await createUser([])
    const paid = await register(payer, event)
    const tooLate = await register(late, event)
    expect([paid.status, tooLate.status]).toEqual(['pending', 'pending'])
    const req = await createPayloadRequest({ user: admin as never, payload })
    const arrive = async (amount: number, reference: string) => {
      serial += 1
      const { created } = await recordIncomingPayments({
        payload,
        req,
        rows: [
          {
            amount,
            currency: 'usd',
            key: `vouch-${stamp}-${serial}`,
            method: 'zelle',
            payer: { name: `Vouch payer ${stamp} ${serial}` },
            receivedAt: new Date().toISOString(),
            reference,
          },
        ],
        source: 'test',
      })
      return created[0]!
    }
    const settle = async (
      payment: number | string,
      registration: number | string,
    ) =>
      allocateIncomingPayment({
        id: payment,
        parts: [
          {
            amount: 2500,
            doc: String(registration),
            kind: 'settle',
            target: REGISTRATIONS_TARGET,
          },
        ],
        payload,
        req,
      })

    await settle(await arrive(2500, '30761847296'), paid.id)
    const confirmed = await payload.findByID({
      collection: 'registrations',
      id: paid.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(confirmed.status).toBe('confirmed')
    expect(confirmed.payment?.status).toBe('paid')
    expect(confirmed.vouch?.reason).toMatch(/Paid in full: zelle 30761847296/)

    // The one seat is taken: the second payment is refused whole, so the
    // money still waits in the inbox and nothing is on the registration.
    const second = await arrive(2500, '30761847297')
    await expect(settle(second, tooLate.id)).rejects.toThrow(/has filled/)
    const untouched = await payload.findByID({
      collection: 'registrations',
      id: tooLate.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(untouched.status).toBe('pending')
    expect(untouched.payment?.entries ?? []).toHaveLength(0)
    expect(
      (
        (await payload.findByID({
          collection: 'incoming-payments' as never,
          id: second,
          depth: 0,
          overrideAccess: true,
        })) as { status?: string }
      ).status,
    ).not.toBe('allocated')
  })

  it('offers a place that opens the same way: the waitlist is promoted to waiting', async () => {
    const event = await vouchedEvent(1)
    const holder = await call(walkInEndpoint, {
      body: {
        eventId: event.id,
        guest: { name: 'Seat Holder' },
        party: [],
        sessionIds: sessionIds(event),
      },
      user: admin,
    })
    expect(holder.body.status).toBe('confirmed')
    const member = await createUser([])
    const queued = await register(member, event)
    expect(queued.status).toBe('waitlisted')

    await payload.update({
      collection: 'registrations',
      id: holder.body.id,
      data: { status: 'cancelled' } as never,
      user: admin as never,
      overrideAccess: true,
    })
    expect(await statusOf(queued.id)).toBe('pending')
  })

  // Money taken at the desk is the same fact as money allocated from the
  // inbox, arriving by another door.
  it('is confirmed by money the desk takes in full, and waitlisted with the money kept when the event has filled', async () => {
    const event = await vouchedEvent(1)
    const desk = await createUser(['reservation:check-in'])
    const bookings = await createUser(['reservation:bookings'])
    const first = await register(await createUser([]), event)
    const second = await register(await createUser([]), event)
    expect([first.status, second.status]).toEqual(['pending', 'pending'])
    const pay = (
      id: number | string,
      amount: number,
      method = 'cash',
      reference?: string,
    ) =>
      call(checkInPaymentEndpoint, {
        body: { amount, method, reference },
        routeParams: { id: String(id) },
        user: desk,
      })
    const emails = (people: { email: string }[]) =>
      people.map((person) => person.email)

    // The screen names who can confirm it without money; part of the money
    // confirms nothing.
    const part = await pay(first.id, 1000)
    expect(part.status).toBe(200)
    expect(part.body.status).toBe('pending')
    expect(emails(part.body.confirmers)).toEqual(
      expect.arrayContaining([bookings.email]),
    )
    expect(emails(part.body.confirmers)).not.toContain(desk.email)
    expect(part.body.mayOverrideCapacity).toBe(false)
    expect(await seatsHeld(event)).toBe(0)

    // The rest settles it: confirmed, the desk member standing behind it.
    const rest = await pay(first.id, 1500, 'check', '00512')
    expect(rest.status).toBe(200)
    expect(rest.body.status).toBe('confirmed')
    const stood = await storedRegistration(first.id)
    expect(stood.vouch?.by).toBe(desk.id)
    expect(stood.vouch?.reason).toBe('Paid in full at the desk: check 00512.')
    expect(stood.payment?.status).toBe('paid')
    expect(await seatsHeld(event)).toBe(1)

    // The one seat is taken: the money is kept, and the registration waits
    // on the list for whoever looks after bookings to approve it.
    const full = await pay(second.id, 2500)
    expect(full.status).toBe(200)
    expect(full.body.status).toBe('waitlisted')
    expect((await storedRegistration(second.id)).payment).toMatchObject({
      amountPaid: 2500,
      status: 'paid',
    })
    expect(await seatsHeld(event)).toBe(1)
  })

  it('lets a payment and a vouch on one registration finish together, the event locked first', async () => {
    const desk = await createUser(['reservation:check-in'])
    const req = await createPayloadRequest({ user: admin as never, payload })
    const vouch = (id: number | string) =>
      call(vouchRegistrationEndpoint, {
        body: { reason: 'On the phone' },
        routeParams: { id: String(id) },
        user: admin,
      })
    const arrived = async () => {
      serial += 1
      const { created } = await recordIncomingPayments({
        payload,
        req,
        rows: [
          {
            amount: 2500,
            currency: 'usd',
            key: `race-${stamp}-${serial}`,
            method: 'zelle',
            payer: { name: `Race payer ${stamp} ${serial}` },
            receivedAt: new Date().toISOString(),
            reference: `race-${serial}`,
          },
        ],
        source: 'test',
      })
      return created[0]!
    }
    const settle = async (payment: number | string, id: number | string) =>
      allocateIncomingPayment({
        id: payment,
        parts: [
          {
            amount: 2500,
            doc: String(id),
            kind: 'settle',
            target: REGISTRATIONS_TARGET,
          },
        ],
        payload,
        req: await createPayloadRequest({ user: admin as never, payload }),
      }).then(
        () => 200,
        (error: { message?: string }) => error.message ?? 'failed',
      )
    // A payment holding the registration's lock and a vouch holding the
    // event's would each wait for the other; several rounds, as the
    // interleaving is the database's.
    for (let round = 0; round < 3; round += 1) {
      const event = await vouchedEvent(4)
      const atDesk = await register(await createUser([]), event)
      const byInbox = await register(await createUser([]), event)
      const payment = await arrived()
      const [paid, vouchedFirst, settled, vouchedSecond] = await Promise.all([
        call(checkInPaymentEndpoint, {
          body: { amount: 2500, method: 'cash' },
          routeParams: { id: String(atDesk.id) },
          user: desk,
        }),
        vouch(atDesk.id),
        settle(payment, byInbox.id),
        vouch(byInbox.id),
      ])
      // Whichever came second found it confirmed: the vouch is told so,
      // and the money is kept.
      expect(paid.status, paid.message).toBe(200)
      expect([200, 409], vouchedFirst.message).toContain(vouchedFirst.status)
      expect(settled).toBe(200)
      expect([200, 409], vouchedSecond.message).toContain(vouchedSecond.status)
      for (const id of [atDesk.id, byInbox.id]) {
        const after = await storedRegistration(id)
        expect(after.status).toBe('confirmed')
        expect(after.payment?.amountPaid).toBe(2500)
      }
    }
  })
})

/** Asked of the collections as a request meets them, role by role. */
describe('who reaches an event and its registrations', () => {
  const asked = (user: User) => ({
    overrideAccess: false as const,
    user: user as never,
  })

  it('lets whoever sets events up change one, and not another module’s administrator', async () => {
    const event = await createEvent({ capacity: 5 })
    const contentAdministrator = await createUser(['content:administrator'])
    await expect(
      payload.update({
        collection: 'events',
        id: event.id,
        data: { title: 'Taken over' } as never,
        ...asked(contentAdministrator),
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'events',
        id: event.id,
        data: { title: 'Taken over' } as never,
        ...asked(await createUser(['reservation:bookings'])),
      }),
    ).rejects.toThrow()
    const renamed = await payload.update({
      collection: 'events',
      id: event.id,
      data: { title: `Renamed ${stamp}` } as never,
      ...asked(admin),
    })
    expect(renamed.title).toBe(`Renamed ${stamp}`)
  })

  it('shows a registration to its owner, to whoever looks after bookings and to its location’s event coordinators, and to nobody else through the collection', async () => {
    const event = await createEvent({ capacity: 5 })
    const owner = await createUser([])
    const registration = await register(owner, event)
    const seenBy = async (user: User) =>
      (
        await payload.find({
          collection: 'registrations',
          depth: 0,
          where: { id: { equals: registration.id } },
          ...asked(user),
        })
      ).totalDocs

    expect(await seenBy(owner)).toBe(1)
    expect(await seenBy(await createUser([]))).toBe(0)
    expect(await seenBy(await createUser(['content:administrator']))).toBe(0)
    // The desk reads a registration from its own pages, never from here.
    expect(await seenBy(await createUser(['reservation:check-in']))).toBe(0)
    expect(
      await seenBy(await createUser(['reservation:stay-coordinator'])),
    ).toBe(0)
    expect(await seenBy(await createUser(['reservation:bookings']))).toBe(1)
    // An event coordinator reads those at their grant's locations' events.
    expect(
      await seenBy(await createUser(['reservation:event-coordinator'])),
    ).toBe(1)
  })
  it("keeps staff's reasons on a registration from its owner", async () => {
    const event = await createEvent({ capacity: 5 })
    const owner = await createUser([])
    const registration = await register(owner, event)
    await payload.update({
      collection: 'registrations',
      context: { skipRegistrationHooks: true },
      data: {
        overrideReason: 'Let in past the limit as a favor.',
        payment: { discountReason: 'Could not afford it.' },
      } as never,
      id: registration.id,
      overrideAccess: true,
    })
    const readBy = (user: User) =>
      payload.findByID({
        collection: 'registrations',
        depth: 0,
        id: registration.id,
        ...asked(user),
      })
    const own = await readBy(owner)
    expect(own.overrideReason).toBeUndefined()
    expect(own.payment?.discountReason).toBeUndefined()
    expect(JSON.stringify(own)).not.toContain('favor')
    const staff = await readBy(await createUser(['reservation:bookings']))
    expect(staff.overrideReason).toBe('Let in past the limit as a favor.')
    expect(staff.payment?.discountReason).toBe('Could not afford it.')
  })
})

describe('a ticket in a wallet', () => {
  let saved: ReturnType<typeof getReservationOptions>['wallet']
  let wallet: ReturnType<typeof createTestWalletOptions>
  let desk: User

  beforeAll(async () => {
    desk = await createUser(['reservation:check-in'])
    const art = join(mkdtempSync(join(tmpdir(), 'pravaha-wallet-')), 'logo.svg')
    writeFileSync(
      art,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#111827"/></svg>',
    )
    const options = getReservationOptions(payload)
    saved = options.wallet
    wallet = createTestWalletOptions()
    options.wallet = { ...wallet, logo: art }
  })

  afterAll(() => {
    getReservationOptions(payload).wallet = saved
  })

  /** Ask an endpoint for a ticket's pass, as a browser following a link would. */
  const ask = async (
    endpoint: typeof appleWalletEndpoint,
    code: string,
    { key, user }: { key?: string; user: null | User },
  ): Promise<Response | { status: number }> => {
    const req = await createPayloadRequest({
      payload,
      user: (user ?? undefined) as never,
    })
    req.routeParams = { code }
    // The query the link carries, as the REST router hands it on.
    Object.assign(req, {
      searchParams: new URLSearchParams(key ? { k: key } : {}),
    })
    try {
      return (await endpoint.handler(req)) as Response
    } catch (error) {
      return { status: (error as { status?: number }).status ?? 500 }
    }
  }

  it('hands the Apple pass, signed, to whoever may open the ticket, while it holds a place', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2500 })
    const member = await createUser([])
    const placed = await register(member, event, { size: 2 })
    const stored = await storedRegistration(placed.id)
    const code = stored.ticketCode!
    const key = computeTicketLinkKey(payload.secret, code)

    const owned = (await ask(appleWalletEndpoint, code, {
      user: member,
    })) as Response
    expect(owned.status).toBe(200)
    expect(owned.headers.get('content-type')).toBe(
      'application/vnd.apple.pkpass',
    )
    expect(owned.headers.get('content-disposition')).toContain(`${code}.pkpass`)
    const files = unzipSync(new Uint8Array(await owned.arrayBuffer()))
    expect(verifyApplePass(files, wallet.apple.wwdr)).toBe(true)
    for (const image of [
      'icon.png',
      'icon@2x.png',
      'icon@3x.png',
      'logo.png',
    ]) {
      expect(files[image]).toBeDefined()
    }
    const json = JSON.parse(Buffer.from(files['pass.json']!).toString()) as {
      barcodes: { altText: string; message: string }[]
      eventTicket: { primaryFields: { value: string }[] }
      serialNumber: string
    }
    expect(json.serialNumber).toBe(code)
    // A pass is made to be shared: it carries the view key, never the one
    // that cancels.
    expect(Buffer.from(files['pass.json']!).toString()).not.toContain(
      computeTicketCancelKey(payload.secret, code),
    )
    expect(json.barcodes[0]!.message.endsWith(buildScanPath(code))).toBe(true)
    expect(json.barcodes[0]!.altText).toBe(stored.checkInCode)
    expect(json.eventTicket.primaryFields[0]!.value).toBe(event.title)

    // The key from the guest's message, with no session; and the desk.
    expect(
      (await ask(appleWalletEndpoint, code, { key, user: null })).status,
    ).toBe(200)
    expect((await ask(appleWalletEndpoint, code, { user: desk })).status).toBe(
      200,
    )

    // Nobody else, and nothing that is not this ticket's key or code.
    const forgedKey = `${key.startsWith('A') ? 'B' : 'A'}${key.slice(1)}`
    const forgedCode = `${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`
    for (const [ticket, asked] of [
      [code, { user: await createUser([]) }],
      [code, { user: null }],
      [code, { key: forgedKey, user: null }],
      [forgedCode, { key, user: null }],
      [forgedCode, { user: desk }],
    ] as const) {
      expect((await ask(appleWalletEndpoint, ticket, asked)).status).toBe(404)
    }

    // A registration that holds no place has no pass.
    await payload.update({
      collection: 'registrations',
      id: placed.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: true,
    })
    expect(
      (await ask(appleWalletEndpoint, code, { key, user: null })).status,
    ).toBe(404)
  })

  it('sends the guest to Google with the ticket signed into the link, and serves the logo Google fetches', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2600 })
    const member = await createUser([])
    const placed = await register(member, event)
    const code = (await storedRegistration(placed.id)).ticketCode!
    const key = computeTicketLinkKey(payload.secret, code)

    const sent = (await ask(googleWalletEndpoint, code, {
      key,
      user: null,
    })) as Response
    expect(sent.status).toBe(302)
    const location = sent.headers.get('location') ?? ''
    expect(location.startsWith(GOOGLE_SAVE_URL)).toBe(true)
    const { payload: claims } = await jwtVerify(
      location.slice(GOOGLE_SAVE_URL.length),
      createPublicKey(wallet.google.serviceAccount.privateKey),
      { audience: 'google', issuer: wallet.google.serviceAccount.clientEmail },
    )
    const { eventTicketObjects } = claims.payload as {
      eventTicketObjects: { barcode: { value: string }; id: string }[]
    }
    expect(eventTicketObjects[0]!.id).toBe(`${wallet.google.issuerId}.${code}`)
    expect(
      eventTicketObjects[0]!.barcode.value.endsWith(buildScanPath(code)),
    ).toBe(true)
    expect(
      (await ask(googleWalletEndpoint, code, { user: await createUser([]) }))
        .status,
    ).toBe(404)

    const req = await createPayloadRequest({ payload })
    const icon = (await walletIconEndpoint.handler(req)) as Response
    expect(icon.status).toBe(200)
    expect(icon.headers.get('content-type')).toBe('image/png')
  })

  it('puts each wallet’s badge in the confirmation, linking the pass with the ticket’s key', async () => {
    await deliverQueuedMail(payload)
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      const event = await createEvent({ capacity: 5, startInHours: 2800 })
      const member = await createUser([])
      const placed = await register(member, event)
      const code = (await storedRegistration(placed.id)).ticketCode!
      const key = computeTicketLinkKey(payload.secret, code)
      const [confirmed] = await mailTo(sinkDir, member.email)
      for (const which of ['apple', 'google']) {
        expect(confirmed!.html).toContain(
          `/api/registrations/ticket/${code}/wallet/${which}?k=${key}`,
        )
        expect(confirmed!.html).toContain(
          `/api/registrations/wallet/badge/${which}?format=png&amp;locale=en`,
        )
      }
      expect(confirmed!.text).toContain('Add to Apple Wallet')
      expect(confirmed!.text).toContain('Open this message on your phone')
    } finally {
      mail.sink = previousSink
    }

    // The badges themselves: SVG for the page, PNG for the message.
    const badge = async (which: string, format: string) => {
      const req = await createPayloadRequest({ payload })
      req.routeParams = { wallet: which }
      Object.assign(req, {
        searchParams: new URLSearchParams({ format, locale: 'hi' }),
      })
      try {
        return (await walletBadgeEndpoint.handler(req)) as Response
      } catch (error) {
        return { status: (error as { status?: number }).status ?? 500 }
      }
    }
    const svg = (await badge('apple', 'svg')) as Response
    expect(svg.headers.get('content-type')).toBe('image/svg+xml')
    expect(svg.headers.get('content-security-policy')).toContain(
      "default-src 'none'",
    )
    const png = (await badge('google', 'png')) as Response
    expect(png.headers.get('content-type')).toBe('image/png')
    expect((await badge('samsung', 'svg')).status).toBe(404)
  })

  it('offers no wallet without its settings', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2700 })
    const member = await createUser([])
    const placed = await register(member, event)
    const code = (await storedRegistration(placed.id)).ticketCode!
    const options = getReservationOptions(payload)
    const offered = options.wallet
    options.wallet = {}
    try {
      for (const endpoint of [appleWalletEndpoint, googleWalletEndpoint]) {
        expect((await ask(endpoint, code, { user: member })).status).toBe(404)
      }
    } finally {
      options.wallet = offered
    }
  })
})

describe('who made or changed a registration', () => {
  it('is shown to staff, never to the member whose registration it is', async () => {
    const event = await createEvent({ capacity: 5 })
    const member = await createUser([])
    const registration = await register(member, event)
    const staff = await createUser(['reservation:bookings'])
    const read = async (user: User) =>
      (await payload.findByID({
        collection: 'registrations',
        depth: 0,
        id: registration.id,
        overrideAccess: false,
        user: user as never,
      })) as unknown as Record<string, unknown>
    const own = await read(member)
    expect(own.id).toBe(registration.id)
    expect(own).not.toHaveProperty('createdBy')
    expect(own).not.toHaveProperty('updatedBy')
    expect(await read(staff)).toHaveProperty('createdBy')
  })
})

describe('what the module records on a registration', () => {
  it('is never written by a staff request', async () => {
    const event = await createEvent({ capacity: 5 })
    const staff = await createUser(['reservation:bookings'])
    const created = await payload.create({
      collection: 'registrations',
      data: {
        bookedBy: admin.id,
        checkInCode: 'AAAAAA',
        customer: (await createUser([])).id,
        event: event.id,
        party: [],
        publicId: 'AAAAAAAAAAAAAAAA',
        reminderSentAt: '2020-01-01T00:00:00.000Z',
        sessions: sessionIds(event).map((session) => ({ session })),
        waiver: { accepted: true },
      } as never,
      depth: 0,
      overrideAccess: false,
      user: staff as never,
    })
    const forged = {
      at: '2020-01-01T00:00:00.000Z',
      by: admin.id,
      reason: 'Known to the house',
    }
    await payload.update({
      collection: 'registrations',
      id: created.id,
      data: { vouch: forged } as never,
      depth: 0,
      overrideAccess: false,
      user: staff as never,
    })
    const stored = await storedRegistration(created.id)
    expect({
      bookedBy: stored.bookedBy,
      checkInCode: stored.checkInCode === 'AAAAAA',
      publicId: stored.publicId === 'AAAAAAAAAAAAAAAA',
      reminderSentAt: stored.reminderSentAt ?? null,
      vouch: {
        at: stored.vouch?.at ?? null,
        by: stored.vouch?.by ?? null,
        reason: stored.vouch?.reason ?? null,
      },
    }).toEqual({
      bookedBy: staff.id,
      checkInCode: false,
      publicId: false,
      reminderSentAt: null,
      vouch: { at: null, by: null, reason: null },
    })
  })
})

describe('an event published in one language only', () => {
  it('takes registrations from a reader of that language, and of no other', async () => {
    const event = await createEvent({ status: 'draft' })
    await payload.update({
      collection: 'events',
      data: { _status: 'published', title: `Evento ${stamp}` } as never,
      id: event.id,
      locale: 'es',
      overrideAccess: true,
    })
    const member = await createUser([])
    const ask = (locale: string) =>
      call(requestRegistrationEndpoint, {
        body: {
          eventId: event.id,
          locale,
          sessionIds: sessionIds(event),
          waiverAccepted: true,
        },
        user: member,
      })
    expect((await ask('en')).refusal?.key).toBe(
      'reservation.refusals.eventNotOpen',
    )
    expect((await ask('es')).status).toBe(201)
  })
})

describe('a payment its member reports', () => {
  let serial = 0
  const onArrival = async (requiresStaffConfirmation = false) => {
    // The ways to pay, as a site lists them in `waysToPay`.
    Object.assign(getPaymentOptions(payload), {
      waysToPay: [
        { handle: 'giving@example.test', method: 'zelle' },
        { method: 'check', payee: 'Example Organization' },
      ],
    })
    const event = await createEvent({ capacity: 10, startInHours: 2900 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          paymentReminderDays: 14,
          requiresStaffConfirmation,
          settlement: 'on-arrival',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    return payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
  }
  const zelle = async (
    member: User,
    registration: { id: number | string },
    reference: string,
    amount = 2500,
  ) =>
    reportPayment({
      input: {
        amount,
        doc: String(registration.id),
        method: 'zelle',
        reference,
        target: REGISTRATIONS_TARGET,
      },
      req: await createPayloadRequest({ user: member as never, payload }),
    })
  /** The settlements queued by registrations paid another way, run now. */
  const settlePaidReports = async () => {
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      limit: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: SETTLE_PAID_REPORT_TASK } },
          { completedAt: { exists: false } },
        ],
      },
    })
    for (const job of docs) {
      await payload.jobs.runByID({ id: job.id, overrideAccess: true })
    }
  }
  const statement = async (reference: string, amount = 2500) => {
    serial += 1
    return recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          amount,
          currency: 'usd',
          key: `reported-${stamp}-${serial}`,
          method: 'zelle',
          payer: { name: 'JANE Q PUBLIC' },
          receivedAt: new Date().toISOString(),
          reference,
        },
      ],
      settlesReports: true,
      source: 'test-statement',
    })
  }

  it('stops asking while it waits for the bank, and the statement settles it by itself', async () => {
    const event = await onArrival()
    const member = await createUser([])
    const registration = await register(member, event)
    const reference = `CTI${stamp}`.slice(0, 12).padEnd(12, 'x')
    const report = await zelle(member, registration, reference.toUpperCase())

    const reported = await storedRegistration(registration.id)
    expect(reported.payment).toMatchObject({
      amountPaid: 0,
      report: report.id,
      status: 'reported',
    })
    // Nothing asks for the money while the report is open.
    expect(
      await remindPayment({
        collection: 'registrations',
        id: String(registration.id),
        links: {},
        payload,
      }),
    ).toBe('skipped')
    const row = (await getCheckInRows({ event, payload })).find(
      (candidate) => candidate.id === String(registration.id),
    )
    expect(row).toMatchObject({
      owing: 2500,
      paymentStatus: 'reported',
      reported: { method: 'zelle', reference: reference.toUpperCase() },
    })

    // The statement prints the number title-cased: it is the same number.
    const { applied } = await statement(
      reference.charAt(0).toUpperCase() + reference.slice(1).toLowerCase(),
    )
    expect(applied).toHaveLength(1)
    const paid = await storedRegistration(registration.id)
    expect(paid.payment).toMatchObject({
      amountPaid: 2500,
      report: null,
      status: 'paid',
    })
    expect(paid.payment?.entries?.at(-1)).toMatchObject({
      amount: 2500,
      enteredBy: null,
      method: 'zelle',
      source: 'inbox',
    })
  })

  it('confirms a registration that waited for a vouch, when the statement pays it', async () => {
    const event = await onArrival(true)
    const member = await createUser([])
    const waiting = await register(member, event)
    expect(waiting.status).toBe('pending')
    const reference = `BAC${stamp}`.slice(0, 12).padEnd(12, 'y')
    await zelle(member, waiting, reference)
    expect((await storedRegistration(waiting.id)).payment?.status).toBe(
      'reported',
    )
    await statement(reference)
    expect(await storedRegistration(waiting.id)).toMatchObject({
      payment: { status: 'paid' },
      status: 'confirmed',
    })
  })

  it('records a check as received by staff, and is taken back by its member', async () => {
    const event = await onArrival()
    const member = await createUser([])
    const registration = await register(member, event, { size: 1 })
    const req = await createPayloadRequest({ user: member as never, payload })
    const report = await reportPayment({
      input: {
        amount: 5000,
        check: {
          accountLast4: '6789',
          number: String(1000 + serial++),
          routing: '021000021',
          writtenOn: new Date().toISOString().slice(0, 10),
        },
        doc: String(registration.id),
        method: 'check',
        target: REGISTRATIONS_TARGET,
      },
      req,
    })
    expect((await storedRegistration(registration.id)).payment?.status).toBe(
      'reported',
    )
    await withdrawReport({ id: report.id, req })
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      report: null,
      status: 'due',
    })

    const again = await reportPayment({
      input: {
        amount: 5000,
        check: {
          accountLast4: '6789',
          number: String(2000 + serial++),
          routing: '021000021',
          writtenOn: new Date().toISOString().slice(0, 10),
        },
        doc: String(registration.id),
        method: 'check',
        target: REGISTRATIONS_TARGET,
      },
      req,
    })
    await receiveReport({
      id: again.id,
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    const paid = await storedRegistration(registration.id)
    expect(paid.payment).toMatchObject({ report: null, status: 'paid' })
    expect(paid.payment?.entries?.at(-1)).toMatchObject({
      amount: 5000,
      method: 'check',
      reference: again.reference,
      source: 'staff',
    })
  })

  it('is settled when the registration is paid another way', async () => {
    const event = await onArrival()
    const member = await createUser([])
    const desk = await createUser(['reservation:check-in'])
    const registration = await register(member, event)
    const report = await zelle(
      member,
      registration,
      `PNC${stamp}`.slice(0, 12).padEnd(12, 'z'),
    )
    const taken = await call(checkInPaymentEndpoint, {
      body: { amount: 2500, method: 'cash' },
      routeParams: { id: String(registration.id) },
      user: desk,
    })
    expect(taken.status).toBe(200)
    await settlePaidReports()
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      report: null,
      status: 'paid',
    })
    expect(
      await payload.findByID({
        collection: 'payment-reports' as never,
        id: report.id,
        depth: 0,
        overrideAccess: true,
      }),
    ).toMatchObject({ resolvedRule: 'paid-in-full', status: 'settled' })
  })

  it('is taken back by its member while the desk takes the payment, both finishing', async () => {
    const event = await onArrival()
    const member = await createUser([])
    const desk = await createUser(['reservation:check-in'])
    const registration = await register(member, event)
    const report = await zelle(
      member,
      registration,
      `DLK${stamp}`.slice(0, 12).padEnd(12, 'd'),
    )
    // The desk takes the registration, as its payment does before it saves.
    const deskReq = await createPayloadRequest({ user: desk as never, payload })
    await initTransaction(deskReq)
    await lockRegistrationToSettle(deskReq, registration.id)
    // The member's withdrawal takes the report, then waits for the registration.
    const withdrawn = withdrawReport({
      id: report.id,
      req: await createPayloadRequest({ user: member as never, payload }),
    }).then(
      () => 'done',
      (error: Error) =>
        String((error.cause as Error | undefined)?.message ?? error.message),
    )
    await expect
      .poll(
        async () => {
          const { rows } = await (
            payload.db as unknown as {
              pool: { query: (sql: string) => Promise<{ rows: unknown[] }> }
            }
          ).pool.query(
            "select 1 from pg_stat_activity where wait_event_type = 'Lock'",
          )
          return rows.length
        },
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0)
    // The desk's payment saves the registration as paid.
    const taken = await payload
      .update({
        collection: 'registrations',
        context: { checkInWrite: true },
        data: {
          payment: {
            entries: [
              {
                amount: 2500,
                enteredBy: desk.id,
                method: 'cash',
                receivedAt: new Date().toISOString(),
                source: 'staff',
              },
            ],
          },
        } as never,
        depth: 0,
        id: registration.id,
        overrideAccess: true,
        req: deskReq,
      })
      .then(async () => {
        await commitTransaction(deskReq)
        return 'done'
      })
      .catch(async (error: Error) => {
        await killTransaction(deskReq)
        return String(
          (error.cause as Error | undefined)?.message ?? error.message,
        )
      })
    expect({ taken, withdrawn: await withdrawn }).toEqual({
      taken: 'done',
      withdrawn: 'done',
    })
    await settlePaidReports()
    expect((await storedRegistration(registration.id)).payment).toMatchObject({
      report: null,
      status: 'paid',
    })
  })

  it('is refused toward someone else’s registration', async () => {
    const event = await onArrival()
    const member = await createUser([])
    const stranger = await createUser([])
    const registration = await register(member, event)
    await expect(
      zelle(stranger, registration, `CTZ${stamp}`.slice(0, 12).padEnd(12, 'w')),
    ).rejects.toMatchObject({
      data: { refusal: { key: 'payment.refusals.reportNotFound' } },
    })
  })
})

describe('a registration with a payment recorded', () => {
  it('is not deleted by staff; one without a payment is', async () => {
    const event = await createEvent({ capacity: 9 })
    const paid = await register(await createUser([]), event)
    await payload.update({
      collection: 'registrations',
      id: paid.id,
      data: {
        payment: {
          entries: [{ amount: 500, method: 'zelle', reference: 'Z-9' }],
        },
      } as never,
      overrideAccess: false,
      user: admin as never,
    })
    await expect(
      payload.delete({
        collection: 'registrations',
        id: paid.id,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toThrow(/cannot be deleted/)

    const unpaid = await register(await createUser([]), event)
    await payload.delete({
      collection: 'registrations',
      id: unpaid.id,
      overrideAccess: false,
      user: admin as never,
    })
  })
})

describe('an event that asks numbers only', () => {
  it('takes a party without names, counts minors only where it says, and checks each in by place', async () => {
    const event = await createEvent({ capacity: 2, sessions: 1 })
    const numbers = (await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        party: { countMinors: false },
        waiver: null,
        waiverRule: 'none',
      } as never,
      overrideAccess: true,
    })) as Event
    const member = await createUser([])
    const placed = await call(requestRegistrationEndpoint, {
      body: {
        eventId: numbers.id,
        // Gender is for a bed: none is asked here, so none is kept.
        party: [{ ageGroup: 'minor', gender: 'female' }, { ageGroup: 'minor' }],
        sessionIds: sessionIds(numbers),
      },
      user: member,
    })
    expect(placed.status).toBe(201)
    // Two minors take no seat: the registrant alone fills one of two.
    expect(placed.body.status).toBe('confirmed')
    const stored = await storedRegistration(placed.body.id)
    expect(stored.party?.map((row) => row.gender ?? null)).toEqual([null, null])
    const held = await getHeldSeats({ event: numbers, payload })
    expect(held.get(sessionIds(numbers)[0]!)).toBe(1)
    const names = getAttendees(stored as never).map(({ name }) => name)
    expect(names[1]).toMatch(/ \+1$/)
    expect(names[2]).toMatch(/ \+2$/)

    // Asking names again refuses a row without one.
    await payload.update({
      collection: 'events',
      id: numbers.id,
      data: { party: { askNames: true } } as never,
      overrideAccess: true,
    })
    const nameless = await call(requestRegistrationEndpoint, {
      body: {
        eventId: numbers.id,
        party: [{ ageGroup: 'adult' }],
        sessionIds: sessionIds(numbers),
      },
      user: await createUser([]),
    })
    expect(nameless.status).toBe(400)
  })
})

describe('an event that sets its own reminder hours', () => {
  const latestReminder = async (id: number | string) =>
    (
      await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        limit: 1,
        overrideAccess: true,
        sort: '-createdAt',
        where: {
          and: [
            { taskSlug: { equals: 'reservationRemindRegistration' } },
            { 'input.id': { equals: String(id) } },
          ],
        },
      })
    ).docs[0]
  const remindsAt = async (registration: Registration) =>
    new Date(
      (await latestReminder(registration.id))!.waitUntil as string,
    ).getTime()
  const getStart = (registration: Registration) =>
    new Date(registration.startTime!).getTime()

  it('reminds at its hours, the site’s where empty, and moves a pending reminder, never a sent one', async () => {
    const event = await createEvent({ capacity: 9, startInHours: 400 })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { reminderHoursBefore: 168 } as never,
      overrideAccess: true,
    })
    const pending = await register(await createUser([]), event)
    const sent = await register(await createUser([]), event)
    // The event's value wins over the site's.
    expect(await remindsAt(pending)).toBe(getStart(pending) - 168 * HOUR)

    await payload.update({
      collection: 'registrations',
      id: sent.id,
      data: { reminderSentAt: new Date().toISOString() } as never,
      overrideAccess: true,
    })
    const sentJob = (await latestReminder(sent.id))!.id

    // A changed value moves the pending reminder, and leaves the sent one.
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { reminderHoursBefore: 24 } as never,
      overrideAccess: true,
    })
    expect(await remindsAt(pending)).toBe(getStart(pending) - 24 * HOUR)
    expect((await latestReminder(sent.id))!.id).toBe(sentJob)

    // Empty falls back to the site's.
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { reminderHoursBefore: null } as never,
      overrideAccess: true,
    })
    expect(await remindsAt(pending)).toBe(
      getStart(pending) -
        getReservationOptions(payload).deadlines.reminderHoursBefore * HOUR,
    )
    expect(
      await remindRegistration({ id: String(sent.id), links: {}, payload }),
    ).toBe('skipped')
  })

  it('reminds a registration again once it is cancelled and reopened', async () => {
    const event = await createEvent({ capacity: 9, startInHours: 420 })
    const member = await createUser([])
    const first = await register(member, event)
    await payload.update({
      collection: 'registrations',
      id: first.id,
      data: { reminderSentAt: new Date().toISOString() } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'registrations',
      id: first.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: true,
    })
    const reopened = await register(member, event)
    expect(reopened.id).toBe(first.id)
    expect(
      (await storedRegistration(reopened.id)).reminderSentAt ?? null,
    ).toBeNull()
  })

  it('reminds a registration again when its event is moved to a new start', async () => {
    const event = await createEvent({
      capacity: 9,
      sessions: 1,
      startInHours: 430,
    })
    const registration = await register(await createUser([]), event)
    await payload.update({
      collection: 'registrations',
      id: registration.id,
      data: { reminderSentAt: new Date().toISOString() } as never,
      overrideAccess: true,
    })
    const [session] = event.sessions ?? []
    const later = (time: string) =>
      new Date(Date.parse(time) + 7 * 24 * HOUR).toISOString()
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        sessions: [
          {
            ...session,
            endTime: later(session!.endTime),
            startTime: later(session!.startTime),
          },
        ],
      } as never,
      overrideAccess: true,
    })
    const moved = (await storedRegistration(registration.id)) as Registration
    expect(moved.reminderSentAt ?? null).toBeNull()
    expect(await remindsAt(moved)).toBe(
      getStart(moved) -
        getReservationOptions(payload).deadlines.reminderHoursBefore * HOUR,
    )
  })

  it('leaves the pending reminders as they are when a save moves nothing', async () => {
    const event = await createEvent({ capacity: 9, startInHours: 410 })
    const registrations = [
      await register(await createUser([]), event),
      await register(await createUser([]), event),
    ]
    const jobsBefore = await Promise.all(
      registrations.map(
        async (registration) => (await latestReminder(registration.id))!.id,
      ),
    )
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { title: `${event.title} renamed` } as never,
      overrideAccess: true,
    })
    expect(
      await Promise.all(
        registrations.map(
          async (registration) => (await latestReminder(registration.id))!.id,
        ),
      ),
    ).toEqual(jobsBefore)
  })
})

describe('a hosted registration with no address to write to', () => {
  const host = (event: Event, more: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'registrations',
      data: {
        event: event.id,
        guest: { name: 'Printed Ticket' },
        party: [],
        sessions: event.sessions!.map((session) => ({
          endTime: session.endTime,
          session: session.id,
          startTime: session.startTime,
        })),
        status: 'confirmed',
        waiver: { accepted: true },
        ...more,
      } as never,
      depth: 0,
      user: admin as never,
      overrideAccess: true,
    })
  const giveAddress = (id: number | string) =>
    payload.update({
      collection: 'registrations',
      id,
      data: {
        guest: {
          email: `printed-${stamp}-${id}@example.test`,
          name: 'Printed Ticket',
        },
      } as never,
      user: admin as never,
      overrideAccess: true,
    })

  it('is not marked as reminded of its event until a reminder goes out', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 440 })
    const registration = await host(event)
    const remind = () =>
      remindRegistration({ id: String(registration.id), links: {}, payload })
    expect(await remind()).toBe('skipped')
    expect(
      (await storedRegistration(registration.id)).reminderSentAt ?? null,
    ).toBeNull()

    // Given an address later, it is reminded, once.
    await giveAddress(registration.id)
    expect(await remind()).toBe('sent')
    expect(
      (await storedRegistration(registration.id)).reminderSentAt,
    ).toBeTruthy()
    expect(await remind()).toBe('skipped')
  })

  it('is not marked as reminded of its payment until a reminder goes out', async () => {
    const event = await createEvent({ capacity: 5, startInHours: 2980 })
    const priced = await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 2500,
          currency: 'usd',
          mode: 'fixed',
          paymentReminderDays: 14,
          settlement: 'on-arrival',
          unit: 'per-person',
        },
      } as never,
      depth: 0,
      overrideAccess: true,
    })
    const registration = await host(priced, {
      payment: {
        amountAgreed: 2500,
        currency: 'usd',
        settlement: 'on-arrival',
      },
    })
    expect(registration.payment).toMatchObject({ status: 'due' })
    const remind = () =>
      remindPayment({
        collection: 'registrations',
        id: String(registration.id),
        links: {},
        payload,
      })
    expect(await remind()).toBe('skipped')
    expect(
      (await storedRegistration(registration.id)).payment?.reminderSentAt ??
        null,
    ).toBeNull()

    await giveAddress(registration.id)
    expect(await remind()).toBe('sent')
    expect(
      (await storedRegistration(registration.id)).payment?.reminderSentAt,
    ).toBeTruthy()
    expect(await remind()).toBe('skipped')
  })
})

describe('more rows than one read used to hold', () => {
  /** 501 published events, each with a session still to come. */
  const seed: Event[] = []
  const madeRegistrations: (number | string)[] = []

  /**
   * Runs `make` for each index, one after another: each create holds a
   * pooled connection for its transaction, so many at once use up the pool.
   */
  const many = async <T>(
    count: number,
    make: (index: number) => Promise<T>,
  ) => {
    const made: T[] = []
    for (let index = 0; index < count; index += 1) made.push(await make(index))
    return made
  }

  /**
   * Creates a registration as an import does, past the placement's checks,
   * and keeps its id for `afterAll`.
   */
  const imported = async (data: Record<string, unknown>) => {
    const registration = await payload.create({
      collection: 'registrations',
      context: { skipRegistrationHooks: true },
      data: { party: [], waiver: { accepted: true }, ...data } as never,
      depth: 0,
      overrideAccess: true,
    })
    madeRegistrations.push(registration.id)
    return registration
  }

  const getSessions = (event: Event) =>
    (event.sessions ?? []).map((session) => ({
      endTime: session.endTime,
      session: session.id,
      startTime: session.startTime,
    }))

  beforeAll(async () => {
    seed.push(
      ...(await many(501, (index) =>
        createEvent({ capacity: 1, sessions: 1, startInHours: 6000 + index }),
      )),
    )
  }, 600_000)

  afterAll(async () => {
    await payload.delete({
      collection: 'registrations',
      overrideAccess: true,
      where: { id: { in: madeRegistrations } },
    })
    await payload.delete({
      collection: 'events',
      overrideAccess: true,
      where: { id: { in: seed.map((event) => event.id) } },
    })
  }, 600_000)

  const missing = (listed: string[]) =>
    seed.map((event) => String(event.id)).filter((id) => !listed.includes(id))

  it('lists every upcoming event, past 100', async () => {
    const upcoming = await createEventServer(
      async () => payload,
    ).getUpcomingEvents('en')
    expect(missing(upcoming.map((event) => String(event.id)))).toEqual([])
  })

  it('puts every event in the subscribed calendar, past 500', async () => {
    const entries = await createEventServer(
      async () => payload,
    ).getCalendarEntries({
      locale: 'en',
      pageUrl: (slug) => slug,
    })
    const urls = entries.map((entry) => entry.url)
    // One session each: every event once, none twice.
    expect(
      seed.filter(
        (event) => urls.filter((url) => url === event.slug).length !== 1,
      ),
    ).toEqual([])
  })

  it('lists every event on the desk’s front page, past 50', async () => {
    const listed = await getCheckInEvents(
      await createPayloadRequest({ payload, user: admin as never }),
    )
    expect(missing(listed.map((event) => event.id))).toEqual([])
  })

  it('promotes a waiting party that fits, behind 100 that do not', async () => {
    const event = await createEvent({ capacity: 1, sessions: 1 })
    // A party of one is two seats, one more than the session holds.
    await many(100, async () =>
      imported({
        customer: (await createUser([])).id,
        event: event.id,
        party: party(1),
        sessions: getSessions(event),
        status: 'waitlisted',
      }),
    )
    const fits = await imported({
      customer: (await createUser([])).id,
      event: event.id,
      sessions: getSessions(event),
      status: 'waitlisted',
    })
    const promoted = await promoteWaitlistFor({
      eventId: event.id,
      reason: PROMOTION_REASONS.capacity,
      req: await createPayloadRequest({ payload }),
    })
    expect((await storedRegistration(fits.id)).status).toBe('confirmed')
    expect(promoted).toBe(1)
  })

  /** Records a bank payment of `amount`, as the payments inbox does. */
  const arrive = async (amount: number) => {
    const { created } = await recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          amount,
          currency: 'usd',
          key: `${stamp}-many-${amount}`,
          method: 'zelle',
          receivedAt: new Date().toISOString(),
        },
      ],
      source: 'test',
    })
    return (await payload.findByID({
      collection: 'incoming-payments' as never,
      id: created[0]!,
      depth: 0,
      overrideAccess: true,
    })) as unknown as IncomingPaymentRow
  }
  const due = (amountAgreed: number) => ({
    amountAgreed,
    amountPaid: 0,
    currency: 'usd',
    settlement: 'on-arrival',
    status: 'due',
  })
  const offeredFor = async (
    amount: number,
    member: null | number | string,
  ): Promise<string[]> =>
    (
      await suggestAllocations({
        member,
        payload,
        payment: await arrive(amount),
        req: await createPayloadRequest({ payload, user: admin as never }),
      })
    ).candidates
      .filter((candidate) => candidate.target === REGISTRATIONS_TARGET)
      .map((candidate) => String(candidate.doc))

  it('offers a member a booking still owed, behind 25 newer', async () => {
    const member = await createUser([])
    const priced = await createEvent({ capacity: 1, sessions: 1 })
    const owed = await imported({
      customer: member.id,
      event: priced.id,
      payment: due(4321),
      sessions: getSessions(priced),
      status: 'confirmed',
    })
    for (const event of seed.slice(0, 25)) {
      await imported({
        customer: member.id,
        event: event.id,
        sessions: getSessions(event),
        status: 'confirmed',
      })
    }
    expect(await offeredFor(4321, member.id)).toContain(String(owed.id))
  })

  it('offers an unknown payer an older booking owing the amount', async () => {
    const event = await createEvent({ capacity: 1, sessions: 1 })
    const owed = await imported({
      customer: (await createUser([])).id,
      event: event.id,
      payment: due(4322),
      sessions: getSessions(event),
      status: 'confirmed',
    })
    await many(50, async () =>
      imported({
        customer: (await createUser([])).id,
        event: event.id,
        payment: due(9999),
        sessions: getSessions(event),
        status: 'confirmed',
      }),
    )
    expect(await offeredFor(4322, null)).toContain(String(owed.id))
  })

  it('books the stay type asked for, past 50 active ones', async () => {
    const types = await many(51, (index) =>
      payload.create({
        collection: 'stay-types',
        data: {
          active: true,
          duration: 60,
          name: `Many types ${stamp} ${index}`,
        } as never,
        overrideAccess: true,
      }),
    )
    try {
      const req = await createPayloadRequest({ payload })
      for (const type of types) {
        expect((await resolveStayType(req, [type.id])).id).toBe(type.id)
      }
    } finally {
      // Inactive again, so no other request takes one as its house's type.
      await payload.update({
        collection: 'stay-types',
        data: { active: false } as never,
        overrideAccess: true,
        where: { id: { in: types.map((type) => type.id) } },
      })
    }
  })

  it('places a stay in the one room that fits, past 50 rooms', async () => {
    const house = await payload.create({
      collection: 'locations',
      data: {
        name: `Many rooms ${stamp}`,
        selfServiceDeadlineHours: 6,
        slug: `many-rooms-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const type = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Many rooms ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const room = (name: string, quantity: number) =>
      payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          capacityMode: 'per-guest',
          location: house.id,
          name,
          quantity,
          services: [type.id],
        } as never,
        overrideAccess: true,
      })
    try {
      // Four beds; each room made after it has two, too few for three.
      const large = await room(`Large ${stamp}`, 4)
      await many(50, (index) => room(`Small ${stamp} ${index}`, 2))
      const member = await createUser([])
      const req = await createPayloadRequest({ user: member as never, payload })
      const start = new Date(Date.now() + 7000 * HOUR)
      const stay = await placeStay({
        data: {
          customer: member.id,
          party: party(2),
          payment: { amountAgreed: 0, currency: 'usd' },
          purpose: 'family-visit',
          waiverAccepted: true,
        },
        endTime: new Date(start.getTime() + 24 * HOUR).toISOString(),
        locationId: house.id,
        req,
        startTime: start.toISOString(),
        stayTypeId: type.id,
        waiverSnapshotId: null,
      })
      expect(getId(stay.resource)).toBe(large.id)
    } finally {
      // Inactive again, so no other test finds this house taking stays.
      await payload.update({
        collection: 'stay-types',
        data: { active: false } as never,
        id: type.id,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'stay-rooms',
        data: { active: false } as never,
        overrideAccess: true,
        where: { location: { equals: house.id } },
      })
    }
  })
})

/**
 * Two sites on one Stripe account each get every event of the account.
 * This site marks what it makes at Stripe with `site: 'events'`; the other
 * marks its own with `site: 'main'`.
 */
describe('a Stripe account another site shares', () => {
  /**
   * A registration owing 18.00, on a site whose Stripe adapter marks what
   * it makes with `site: 'events'`, its pages made by a fake that keeps
   * what it was asked; `run` restores the site's adapter after.
   */
  const onMarkedSite = async (
    hours: number,
    run: (args: {
      asked: {
        metadata: Record<string, string>
        payment_intent_data: { metadata: Record<string, string> }
      }[]
      payer: User
      registration: Registration
    }) => Promise<void>,
  ) => {
    const event = await createEvent({ capacity: 2, startInHours: hours })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 1800,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-party',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    const payer = await createUser([])
    const registration = (await placeRegistration({
      customerId: payer.id,
      event: priced,
      party: [],
      req: await createPayloadRequest({ user: payer as never, payload }),
      sessionIds: sessionIds(priced),
      waiverAccepted: true,
    })) as Registration
    const asked: Parameters<typeof run>[0]['asked'] = []
    const options = getPaymentOptions(payload)
    const adapters = options.processors
    options.processors = [
      {
        ...adapters[0]!,
        client: () =>
          ({
            checkout: {
              sessions: {
                create: async (params: (typeof asked)[number]) => {
                  asked.push(params)
                  return {
                    id: `cs_marked_${registration.id}`,
                    url: 'https://checkout.test/marked',
                  }
                },
              },
            },
            customers: { create: async () => ({ id: `cus_marked_${stamp}` }) },
            // A charge with nothing refunded or disputed.
            paymentIntents: {
              retrieve: async (id: string) => ({
                id,
                latest_charge: {
                  amount_refunded: 0,
                  disputed: false,
                  id: `ch_${id}`,
                },
              }),
            },
          }) as never,
        siteMark: { key: 'site', value: 'events' },
      } as (typeof adapters)[number],
    ]
    try {
      await run({ asked, payer, registration })
    } finally {
      options.processors = adapters
    }
  }

  it('marks the Stripe page it opens, and the payment, as this site’s', async () => {
    await onMarkedSite(3010, async ({ asked, payer, registration }) => {
      const opened = await call(registrationCheckoutEndpoint, {
        body: {},
        routeParams: { id: String(registration.id) },
        user: payer,
      })
      expect(opened.body).toEqual({ url: 'https://checkout.test/marked' })
      expect(asked).toHaveLength(1)
      expect(asked[0]!.metadata).toMatchObject({ site: 'events' })
      expect(asked[0]!.payment_intent_data.metadata).toMatchObject({
        site: 'events',
      })
    })
  })

  it('leaves alone a page another site on the same Stripe account made', async () => {
    await onMarkedSite(3015, async ({ registration }) => {
      // The other site sold its own booking of the same id, and Stripe
      // sends every event of the account to both.
      const theirs = (type: string, payment_status: string) =>
        ({
          data: {
            object: {
              amount_total: 1800,
              currency: 'usd',
              id: `cs_theirs_${stamp}`,
              metadata: {
                bookingCollection: 'registrations',
                bookingId: String(registration.id),
                site: 'main',
              },
              mode: 'payment',
              payment_intent: `pi_theirs_${stamp}`,
              payment_status,
            },
          },
          type,
        }) as never
      for (const [type, paid] of [
        ['checkout.session.completed', 'unpaid'],
        ['checkout.session.completed', 'paid'],
        ['checkout.session.async_payment_succeeded', 'paid'],
        ['checkout.session.async_payment_failed', 'unpaid'],
        ['checkout.session.expired', 'unpaid'],
      ] as const) {
        await RESERVATION_STRIPE_WEBHOOKS[type]!({
          event: theirs(type, paid),
          req: await createPayloadRequest({ payload }),
          stripe: stripeThatPaidWith('card') as never,
        })
      }
      expect(await storedRegistration(registration.id)).toMatchObject({
        payment: { amountPaid: 0, processingPaymentId: null, status: 'due' },
        status: 'confirmed',
      })
    })
  })

  it('records its own page, and one made before the site had a mark', async () => {
    await onMarkedSite(3020, async ({ registration }) => {
      const page = (site?: string) =>
        ({
          data: {
            object: {
              amount_total: 900,
              currency: 'usd',
              id: `cs_own_${site ?? 'unmarked'}_${stamp}`,
              metadata: {
                bookingCollection: 'registrations',
                bookingId: String(registration.id),
                ...(site ? { site } : {}),
              },
              mode: 'payment',
              payment_intent: `pi_own_${site ?? 'unmarked'}_${stamp}`,
              payment_status: 'paid',
            },
          },
          type: 'checkout.session.completed',
        }) as never
      for (const site of ['events', undefined]) {
        await RESERVATION_STRIPE_WEBHOOKS['checkout.session.completed']!({
          event: page(site),
          req: await createPayloadRequest({ payload }),
          stripe: stripeThatPaidWith('card') as never,
        })
      }
      expect((await storedRegistration(registration.id)).payment).toMatchObject(
        {
          amountPaid: 1800,
          status: 'paid',
        },
      )
    })
  })
})

describe('sessions and locations that registrations name', () => {
  it('refuses a save that drops or renumbers a session a registration holds', async () => {
    const event = await createEvent({ capacity: 1, sessions: 1 })
    const guest = await createUser([])
    await register(guest, event)
    const [session] = event.sessions ?? []
    await expect(
      payload.update({
        collection: 'events',
        id: event.id,
        data: {
          sessions: [
            {
              capacity: 1,
              endTime: session!.endTime,
              label: session!.label,
              startTime: session!.startTime,
            },
          ],
        } as never,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toThrow()
    const stored = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(sessionIds(stored as Event)).toEqual(sessionIds(event))
  })

  it('refuses to publish a draft that dropped a session a registration holds', async () => {
    const event = await createEvent({ capacity: 1, sessions: 2 })
    const guest = await createUser([])
    const [first, second] = event.sessions ?? []
    await register(guest, event, { ids: [first!.id!] })
    await payload.update({
      collection: 'events',
      id: event.id,
      data: { sessions: [second] } as never,
      draft: true,
      overrideAccess: false,
      user: admin as never,
    })
    await expect(
      payload.update({
        collection: 'events',
        id: event.id,
        data: { _status: 'published' } as never,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toThrow()
    const published = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      draft: false,
      overrideAccess: true,
    })
    expect(sessionIds(published as Event)).toEqual(sessionIds(event))
  })

  it('lets a session go once every registration naming it is cancelled', async () => {
    const event = await createEvent({ capacity: 1, sessions: 2 })
    const guest = await createUser([])
    const [first, second] = event.sessions ?? []
    const registration = await register(guest, event, { ids: [first!.id!] })
    await payload.update({
      collection: 'registrations',
      data: { status: 'cancelled' } as never,
      id: (registration as { id: number | string }).id,
      overrideAccess: true,
    })
    const saved = await payload.update({
      collection: 'events',
      id: event.id,
      data: { sessions: [second] } as never,
      overrideAccess: false,
      user: admin as never,
    })
    expect(sessionIds(saved as Event)).toEqual([second!.id])
  })
  it('refuses to delete a location an event names', async () => {
    const location = await payload.create({
      collection: 'locations',
      data: {
        name: `Far hall ${stamp}`,
        slug: `far-hall-${stamp}`,
        timezone: 'Pacific/Honolulu',
      } as never,
      overrideAccess: true,
    })
    const event = await createEvent({ location: location.id, sessions: 1 })
    await expect(
      payload.delete({
        collection: 'locations',
        id: location.id,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    const stored = await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stored.location).toBe(location.id)
  })
})
