import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getCheckInRows } from '../../src/server/get-check-in-answer'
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
      email: `desk-owing-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Desk',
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
      slug: `desk-owing-waiver-${stamp}`,
      title: `Desk owing waiver ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  waiverId = waiver.id
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Desk owing hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `desk-owing-hall-${stamp}`,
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
      slug: `desk-owing-event-${stamp}-${counter}`,
      title: `Desk owing event ${stamp} ${counter}`,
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
 * A waitlisted registration holds no place, so the desk list counts nothing
 * of its price as owing, neither on its line nor in the total.
 */

beforeAll(setUp)
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a waitlisted registration at the desk', () => {
  it('is not counted as owing on the desk list', async () => {
    const start = new Date(Date.now() + 2400 * HOUR)
    const event = await createEvent([
      { capacity: 1, end: new Date(start.getTime() + 2 * HOUR), start },
    ])
    await payload.update({
      collection: 'events',
      id: event.id,
      data: {
        pricing: {
          amount: 5000,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'on-arrival',
          unit: 'per-person',
        },
      } as never,
      overrideAccess: true,
    })
    const priced = (await payload.findByID({
      collection: 'events',
      id: event.id,
      depth: 0,
      overrideAccess: true,
    })) as Event

    const first = await register(await createUser(), priced)
    const second = await register(await createUser(), priced)
    // Preconditions: one holds the only seat, the other waits.
    expect(first.status).toBe('confirmed')
    expect(second.status).toBe('waitlisted')

    const rows = await getCheckInRows({ event: priced, payload })
    const waiting = rows.find((row) => row.id === String(second.id))
    expect(waiting, 'the waitlisted row is on the desk list').toBeDefined()
    expect
      .soft(
        waiting?.owing,
        `waitlisted row owes (payment status ${waiting?.paymentStatus})`,
      )
      .toBe(0)
    const total = rows.reduce((sum, row) => sum + row.owing, 0)
    expect.soft(total, 'desk "owing in all" total').toBe(5000)
  })
})
