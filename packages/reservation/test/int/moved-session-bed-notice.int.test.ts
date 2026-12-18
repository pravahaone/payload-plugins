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
      email: `bed-notice-${stamp}-${crypto.randomUUID()}@example.test`,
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
      slug: `bed-notice-waiver-${stamp}`,
      title: `Bed notice waiver ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  waiverId = waiver.id
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Bed notice hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `bed-notice-hall-${stamp}`,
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
      slug: `bed-notice-event-${stamp}-${counter}`,
      title: `Bed notice event ${stamp} ${counter}`,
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
 * When a moved session leaves a member's linked room not free, the "no bed
 * free" notice to staff names the member, not "A guest". The room clash
 * (the 409 from `syncLinkedStayNights`) is stood in for by a wrapper; the
 * notice's arguments are read from a wrapper on `sendBedNeededNotice`.
 */

const spy = vi.hoisted(() => ({
  clash: false,
  notices: [] as { guestName: string; registrationId: unknown }[],
}))
vi.mock('../../src/server/lodging', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/server/lodging')>()
  return {
    ...actual,
    syncLinkedStayNights: async (
      ...args: Parameters<typeof actual.syncLinkedStayNights>
    ) => {
      if (spy.clash) {
        throw Object.assign(new Error('room not free'), { status: 409 })
      }
      return actual.syncLinkedStayNights(...args)
    },
  }
})
vi.mock('../../src/server/stay-notifications', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/server/stay-notifications')>()
  return {
    ...actual,
    sendBedNeededNotice: async (
      args: Parameters<typeof actual.sendBedNeededNotice>[0],
    ) => {
      spy.notices.push({
        guestName: args.guestName,
        registrationId: args.registrationId,
      })
      return actual.sendBedNeededNotice(args)
    },
  }
})

beforeAll(setUp)
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the "no bed free" notice after a session moved', () => {
  it("names the member, not 'A guest'", async () => {
    const start = new Date(Date.now() + 2400 * HOUR)
    const event = await createEvent([
      { capacity: 5, end: new Date(start.getTime() + 2 * HOUR), start },
    ])
    const member = await createUser()
    const registration = await register(member, event)
    expect(registration.status).toBe('confirmed')

    spy.clash = true
    try {
      const session = event.sessions![0]!
      await payload.update({
        collection: 'events',
        data: {
          sessions: [
            {
              ...session,
              endTime: new Date(start.getTime() + 27 * HOUR).toISOString(),
              startTime: new Date(start.getTime() + 25 * HOUR).toISOString(),
            },
          ],
        } as never,
        id: event.id,
        overrideAccess: true,
      })
    } finally {
      spy.clash = false
    }
    const notice = spy.notices.find(
      (each) => String(each.registrationId) === String(registration.id),
    )
    // Precondition: the move reached the notice.
    expect(
      notice,
      'a bed-needed notice for the moved registration',
    ).toBeDefined()
    expect
      .soft(notice?.guestName, 'guest name in the staff notice')
      .not.toBe('A guest')
    expect
      .soft(notice?.guestName, 'guest name in the staff notice')
      .toMatch(/Ada/)
  })
})
