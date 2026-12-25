import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getCalendar } from '../../src/server/calendar'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event } from '../../src/types'

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
type User = { email: string; id: number | string }
let locationId: number | string
let waiverId: number | string
let counter = 0

const createUser = async (): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `in-order-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Ada',
      grants: [],
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

const paragraph = (text: string) => ({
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
            text,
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
})

const setUp = async () => {
  payload = await getPayload({ config })
  const waiver = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: 'published',
      body: paragraph('I take part at my own risk.'),
      effectiveDate: new Date().toISOString(),
      slug: `in-order-waiver-${stamp}`,
      title: `In order waiver ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  waiverId = waiver.id
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `in-order-NNN hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `in-order-hall-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  locationId = location.id
}

const createEvent = async (
  sessions: { capacity?: number; end: Date; start: Date }[],
  extra: Record<string, unknown> = {},
): Promise<Event> => {
  counter += 1
  return (await payload.create({
    collection: 'events',
    data: {
      _status: 'published',
      attendance: 'any-sessions',
      checkInOpensMinutesBefore: 60 * 24 * 365,
      location: locationId,
      sessions: sessions.map((session, index) => ({
        capacity: session.capacity ?? 2,
        endTime: session.end.toISOString(),
        label: `Day ${index + 1}`,
        startTime: session.start.toISOString(),
      })),
      slug: `in-order-event-${stamp}-${counter}`,
      title: `in-order-NNN event ${stamp} ${counter}`,
      waiver: waiverId,
      ...extra,
    } as never,
    overrideAccess: true,
  })) as Event
}

const register = async (user: User, event: Event, ids?: string[]) =>
  placeRegistration({
    customerId: user.id,
    event,
    party: [],
    req: await createPayloadRequest({ user: user as never, payload }),
    sessionIds:
      ids ?? (event.sessions ?? []).map((session) => session.id ?? ''),
    waiverAccepted: true,
  })

/**
 * The files a registration mail carries: the mail sink keeps no attachment,
 * so the delivery is wrapped to see them.
 */
type Mail = {
  attachments?: { content: string; filename: string }[]
  subject: string
  to: string
}
const mails = vi.hoisted(() => [] as unknown[])
vi.mock('@pravahaone/payload-messaging/server', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@pravahaone/payload-messaging/server')
    >()
  return {
    ...actual,
    deliverEmail: (...args: Parameters<typeof actual.deliverEmail>) => {
      mails.push(args[1])
      return actual.deliverEmail(...args)
    },
  }
})

const getMails = (user: User) =>
  (mails as Mail[]).filter(({ to }) => to === user.email)

/** The calendar file of a mail, its folded lines made whole. */
const getCalendarFile = (mail: Mail | undefined) =>
  mail?.attachments
    ?.find(({ filename }) => filename === 'event.ics')
    ?.content.replace(/\r\n /g, '')

/** The lines of one property over the entries of a file, in their order. */
const getLines = (ics: string | undefined, property: string) =>
  (ics ?? '')
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((entry) =>
      entry.split('\r\n').find((line) => line.startsWith(property)),
    )

beforeAll(setUp)
afterAll(async () => {
  await payload.db.destroy?.()
})

const at = (iso: string) => {
  const start = new Date(iso)
  return { capacity: 5, end: new Date(start.getTime() + 2 * HOUR), start }
}

describe('the calendar file of a registration mail', () => {
  it('has an entry for each session registered for, as the calendar has it, in time order', async () => {
    const event = await createEvent([
      at('2027-06-01T10:00:00.000Z'),
      at('2027-06-02T10:00:00.000Z'),
      at('2027-06-03T10:00:00.000Z'),
    ])
    const [one, , three] = (event.sessions ?? []).map(({ id }) => id ?? '')
    const member = await createUser()
    // Asked in the order Day 3, Day 1.
    const registration = await register(member, event, [three!, one!])
    expect((registration.sessions ?? []).map((row) => row.session)).toEqual([
      three,
      one,
    ])

    const ics = getCalendarFile(getMails(member)[0])
    const feed = (
      await getCalendar(payload, { event: event.slug, locale: 'en' })
    ).ics.replace(/\r\n /g, '')
    expect(getLines(ics, 'UID')).toEqual([
      `UID:event-${event.id}-${one}@pravaha`,
      `UID:event-${event.id}-${three}@pravaha`,
    ])
    for (const property of [
      'DTEND',
      'DTSTART',
      'LOCATION',
      'DESCRIPTION',
      'SUMMARY',
      'UID',
      'URL',
    ]) {
      const [first, , last] = getLines(feed, property)
      expect(first, property).toBeDefined()
      expect(getLines(ics, property), property).toEqual([first, last])
    }
    expect(ics).not.toContain('METHOD')
    expect(ics).not.toContain('X-WR-CALNAME')
  })

  it('writes an all-day session as its dates', async () => {
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        attendance: 'any-sessions',
        location: locationId,
        sessions: [
          {
            allDay: true,
            capacity: 5,
            firstDay: '2027-07-04T12:00:00.000Z',
            lastDay: '2027-07-06T12:00:00.000Z',
          },
        ],
        slug: `in-order-all-day-${stamp}`,
        title: `in-order all day ${stamp}`,
        waiver: waiverId,
      } as never,
      overrideAccess: true,
    })) as Event
    const member = await createUser()
    await register(member, event)
    const ics = getCalendarFile(getMails(member)[0])
    expect(getLines(ics, 'DTSTART')).toEqual(['DTSTART;VALUE=DATE:20270704'])
    expect(getLines(ics, 'DTEND')).toEqual(['DTEND;VALUE=DATE:20270707'])
  })

  it('keeps the identity of a session that moves, and a canceled registration has no file', async () => {
    const event = await createEvent([at('2027-08-01T10:00:00.000Z')])
    const member = await createUser()
    const registration = await register(member, event)
    const before = getCalendarFile(getMails(member)[0])
    const moved = at('2027-08-08T12:00:00.000Z')
    await payload.update({
      collection: 'events',
      data: {
        sessions: event.sessions!.map((session) => ({
          ...session,
          endTime: moved.end.toISOString(),
          startTime: moved.start.toISOString(),
        })),
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const after = getCalendarFile(getMails(member).at(-1))
    expect(getMails(member)).toHaveLength(2)
    expect(getLines(after, 'UID')).toEqual(getLines(before, 'UID'))
    expect(getLines(after, 'DTSTART')).not.toEqual(getLines(before, 'DTSTART'))
    expect(getLines(after, 'DTSTART')[0]).toContain('20270808')

    await payload.update({
      collection: 'registrations',
      data: { status: 'cancelled' } as never,
      id: registration.id,
      overrideAccess: true,
    })
    expect(getMails(member)).toHaveLength(3)
    expect(getCalendarFile(getMails(member).at(-1))).toBeUndefined()
  })
})
