import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { schedulePublishHandler } from '@payloadcms/ui/utilities/schedulePublishHandler'
import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event } from '../../src/types'

/**
 * An event kept as a draft is published on a set day, as pages and posts
 * are: the panel's own handler queues the job, and the job publishes the
 * event in the name of whoever scheduled it, so the event's own hooks run
 * as on a publish by hand.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
let locationId: number | string
let counter = 0

type User = { email: string; id: number | string }

const createUser = async (roles: string[]): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `schedule-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Int',
      grants: roles.map((role) => ({ note: 'test', role })),
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

const createEvent = async (
  status: 'draft' | 'published',
  capacity: number,
): Promise<Event> => {
  counter += 1
  const start = Date.now() + 2400 * HOUR
  return (await payload.create({
    collection: 'events',
    data: {
      _status: status,
      location: locationId,
      sessions: [
        {
          capacity,
          endTime: new Date(start + 2 * HOUR).toISOString(),
          label: 'Day 1',
          startTime: new Date(start).toISOString(),
        },
      ],
      slug: `scheduled-event-${stamp}-${counter}`,
      title: `Scheduled event ${stamp} ${counter}`,
    } as never,
    draft: status === 'draft',
    overrideAccess: true,
  })) as Event
}

/** Schedules the event's publish a minute ahead, as the panel does for `user`. */
const schedule = async (event: Event, user: User) =>
  schedulePublishHandler({
    type: 'publish',
    date: new Date(Date.now() + 60_000),
    doc: { relationTo: 'events', value: String(event.id) },
    // In one language, as "Publish in" does: publishing all needs a title in
    // each.
    localeToPublish: payload.config.localization
      ? payload.config.localization.defaultLocale
      : undefined,
    req: await createPayloadRequest({
      payload,
      user: { ...user, collection: 'users' } as never,
    }),
  } as never)

/** Runs the event's queued publish now, as the jobs route would on the day. */
const runScheduled = async (event: Event) => {
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    overrideAccess: true,
    where: {
      and: [
        { taskSlug: { equals: 'schedulePublish' } },
        { 'input.doc.value': { equals: String(event.id) } },
      ],
    },
  })
  expect(docs).toHaveLength(1)
  const id = docs[0]!.id
  // The day comes: the job waits until then.
  await payload.update({
    collection: 'payload-jobs',
    data: { waitUntil: new Date(Date.now() - 1000).toISOString() },
    id,
    overrideAccess: true,
  })
  const ran = await payload.jobs.runByID({
    id,
    overrideAccess: true,
    silent: true,
  })
  return ran.jobStatus?.[id]?.status
}

const stored = async (event: Event) =>
  (await payload.findByID({
    collection: 'events',
    depth: 0,
    id: event.id,
    overrideAccess: true,
  })) as Event & { _status?: string }

beforeAll(async () => {
  payload = await getPayload({ config })
  locationId = (
    await payload.create({
      collection: 'locations',
      data: {
        name: `Scheduled hall ${stamp}`,
        slug: `scheduled-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
  ).id
})
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('an event published on a set day', () => {
  it('is published by the job its editor scheduled', async () => {
    const editor = await createUser(['reservation:administrator'])
    const event = await createEvent('draft', 2)
    await schedule(event, editor)
    expect((await stored(event))._status).toBe('draft')
    expect(await runScheduled(event)).toBe('success')
    expect((await stored(event))._status).toBe('published')
  })

  it('runs the event’s hooks, so a capacity raised in the draft promotes the waitlist', async () => {
    const editor = await createUser(['reservation:administrator'])
    const event = await createEvent('published', 1)
    const placed = []
    for (const member of [await createUser([]), await createUser([])]) {
      placed.push(
        await placeRegistration({
          customerId: member.id,
          event,
          party: [],
          req: await createPayloadRequest({ payload, user: member as never }),
          sessionIds: (event.sessions ?? []).map(({ id }) => id ?? ''),
          waiverAccepted: true,
        }),
      )
    }
    expect(placed.map(({ status }) => status)).toEqual([
      'confirmed',
      'waitlisted',
    ])
    await payload.update({
      collection: 'events',
      data: {
        sessions: (event.sessions ?? []).map((session) => ({
          ...session,
          capacity: 2,
        })),
      } as never,
      draft: true,
      id: event.id,
      overrideAccess: true,
    })
    await schedule(event, editor)
    expect(await runScheduled(event)).toBe('success')
    const after = await payload.findByID({
      collection: 'registrations',
      depth: 0,
      id: placed[1]!.id,
      overrideAccess: true,
    })
    expect(after.status).toBe('confirmed')
  })

  it('is refused to a member who may not manage events', async () => {
    const member = await createUser([])
    const event = await createEvent('draft', 2)
    await expect(schedule(event, member)).rejects.toThrow(/not allowed/)
    expect((await stored(event))._status).toBe('draft')
  })
})
