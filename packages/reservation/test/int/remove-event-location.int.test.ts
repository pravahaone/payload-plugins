import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import type { Event } from '../../src/types'

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
let locationId: number | string
let waiverId: number | string
let counter = 0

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
      slug: `remove-location-waiver-${stamp}`,
      title: `Remove location waiver ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  waiverId = waiver.id
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Remove location hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `remove-location-hall-${stamp}`,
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
      slug: `remove-location-event-${stamp}-${counter}`,
      title: `Remove location event ${stamp} ${counter}`,
      waiver: waiverId,
      ...extra,
    } as never,
    overrideAccess: true,
  })) as Event
}

/**
 * A save that touches no time does not move an event's sessions. Removing
 * the location puts the sessions in the app's zone, so a later, unrelated
 * save keeps them where they are.
 */

beforeAll(setUp)
afterAll(async () => {
  await payload.db.destroy?.()
})

type Stored = {
  sessions?: { startTime: string; startTime_tz?: string }[]
}

const read = async (id: number | string) =>
  (await payload.findByID({
    collection: 'events',
    depth: 0,
    id,
    overrideAccess: true,
  })) as unknown as Stored

describe('removing an event location', () => {
  it('moves no session on a later save that touches no time', async () => {
    const siteZone = payload.config.admin?.timezones?.defaultTimezone
    const placeZone = siteZone === 'Asia/Tokyo' ? 'Europe/London' : 'Asia/Tokyo'
    const place = await payload.create({
      collection: 'locations',
      data: {
        name: `Remove-location far ${stamp}`,
        slug: `remove-location-far-${stamp}`,
        timezone: placeZone,
      } as never,
      overrideAccess: true,
    })
    const start = new Date('2027-06-01T10:00:00.000Z')
    const event = await createEvent(
      [{ end: new Date(start.getTime() + 2 * HOUR), start }],
      { location: place.id },
    )
    const created = await read(event.id)
    // Preconditions: the session is in the place's zone, not the site's.
    expect(created.sessions?.[0]?.startTime_tz).toBe(placeZone)
    expect(placeZone).not.toBe(siteZone)

    await payload.update({
      collection: 'events',
      data: { location: null } as never,
      id: event.id,
      overrideAccess: true,
    })
    const afterRemove = await read(event.id)

    await payload.update({
      collection: 'events',
      data: { title: `Remove-location renamed ${stamp}` } as never,
      id: event.id,
      overrideAccess: true,
    })
    const afterRename = await read(event.id)

    expect
      .soft(
        afterRemove.sessions?.[0]?.startTime_tz,
        'session zone right after the location was removed',
      )
      .toBe(siteZone)
    expect
      .soft(
        afterRename.sessions?.[0]?.startTime,
        `start after a save that only renamed the event (zone ${afterRemove.sessions?.[0]?.startTime_tz} -> ${afterRename.sessions?.[0]?.startTime_tz})`,
      )
      .toBe(afterRemove.sessions?.[0]?.startTime)
  })
})
