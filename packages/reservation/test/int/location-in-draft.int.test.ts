import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * Deleting a location is refused while an event's newest draft names it,
 * even when the event's published row names another location; and a
 * location that only an old row names, which the newest draft moved away
 * from, can go.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
let counter = 0

const createLocation = async (name: string) =>
  (
    await payload.create({
      collection: 'locations',
      data: {
        name: `Draft place ${name} ${stamp}`,
        slug: `draft-place-${name}-${stamp}`,
      } as never,
      overrideAccess: true,
    })
  ).id

const createEvent = async (
  location: number | string,
  status: 'draft' | 'published',
) => {
  counter += 1
  const start = Date.now() + 2400 * HOUR
  return payload.create({
    collection: 'events',
    data: {
      _status: status,
      location,
      sessions: [
        {
          capacity: 2,
          endTime: new Date(start + 2 * HOUR).toISOString(),
          label: 'Day 1',
          startTime: new Date(start).toISOString(),
        },
      ],
      slug: `draft-place-event-${stamp}-${counter}`,
      title: `Draft place event ${stamp} ${counter}`,
    } as never,
    draft: status === 'draft',
    overrideAccess: true,
  })
}

const moveInDraft = (id: number | string, location: number | string) =>
  payload.update({
    collection: 'events',
    data: { location } as never,
    draft: true,
    id,
    overrideAccess: true,
  })

const newestDraftLocation = async (id: number | string) => {
  const event = (await payload.findByID({
    collection: 'events',
    depth: 0,
    draft: true,
    id,
    overrideAccess: true,
  })) as { location?: null | number | string }
  return event.location ?? null
}

const tryDelete = async (id: number | string) => {
  try {
    await payload.delete({ collection: 'locations', id, overrideAccess: true })
    return 'deleted'
  } catch (error) {
    return (error as Error).message
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
})
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a location named only by an event’s newer draft', () => {
  it('refuses to delete the location a published event’s newer draft moved it to, and the draft keeps it', async () => {
    const a = await createLocation('a')
    const b = await createLocation('b')
    const event = await createEvent(a, 'published')
    await moveInDraft(event.id, b)
    expect(await newestDraftLocation(event.id)).toBe(b)
    const outcome = await tryDelete(b)
    expect({
      delete: outcome,
      draftLocation: await newestDraftLocation(event.id),
    }).toEqual({
      delete: expect.stringMatching(/held at this location/),
      draftLocation: b,
    })
  })

  it('lets the first location of a never-published event go once its newest draft moved away', async () => {
    const a = await createLocation('c')
    const b = await createLocation('d')
    const event = await createEvent(a, 'draft')
    await moveInDraft(event.id, b)
    expect(await newestDraftLocation(event.id)).toBe(b)
    expect(await tryDelete(a)).toBe('deleted')
  })
})
