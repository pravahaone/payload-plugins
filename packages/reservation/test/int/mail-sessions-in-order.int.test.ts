import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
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
 * The calendar file in a registration mail runs from the earliest session
 * start to the latest session end, whatever order the registration's rows
 * are in. The builder is wrapped to see what the mail asks of it; the mail
 * sink keeps no attachment.
 */

const icsCalls = vi.hoisted(
  () => [] as { end: string; start: string; uid: string }[],
)
vi.mock('../../src/lib/ics', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/lib/ics')>()
  return {
    ...actual,
    buildIcsEvent: (args: Parameters<typeof actual.buildIcsEvent>[0]) => {
      icsCalls.push({
        end: new Date(args.end as never).toISOString(),
        start: new Date(args.start as never).toISOString(),
        uid: String(args.uid),
      })
      return actual.buildIcsEvent(args)
    },
  }
})

beforeAll(setUp)
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the calendar file of a registration mail', () => {
  it('spans the earliest start to the latest end', async () => {
    const day1 = new Date('2027-06-01T10:00:00.000Z')
    const day2 = new Date('2027-06-02T10:00:00.000Z')
    const event = await createEvent([
      { capacity: 5, end: new Date(day1.getTime() + 2 * HOUR), start: day1 },
      { capacity: 5, end: new Date(day2.getTime() + 2 * HOUR), start: day2 },
    ])
    const [one, two] = (event.sessions ?? []).map((session) => session.id ?? '')
    // Asked in the order Day 2, Day 1.
    const registration = await register(await createUser(), event, [two!, one!])
    const stored = (registration.sessions ?? []).map((row) => row.session)
    // Precondition: the rows are kept in the order asked.
    expect(stored).toEqual([two, one])
    const { deliverQueuedMail } =
      await import('@pravahaone/payload-messaging/server')
    await deliverQueuedMail(payload)

    const mine = icsCalls.filter((call) =>
      call.uid.startsWith(`registration-${registration.id}@`),
    )
    expect(mine.length, 'the mail carried a calendar file').toBeGreaterThan(0)
    expect.soft(mine[0]?.start, 'calendar DTSTART').toBe(day1.toISOString())
    expect
      .soft(mine[0]?.end, 'calendar DTEND')
      .toBe(new Date(day2.getTime() + 2 * HOUR).toISOString())
  })
})
