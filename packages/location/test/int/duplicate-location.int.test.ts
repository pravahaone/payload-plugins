import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/standalone.config'
import { getMainLocation } from '../../src/entities'

/**
 * "Duplicate" on the main location, as the admin panel sends it (no body),
 * leaves the original as the main location; the copy is another branch.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('duplicating the main location', () => {
  it('keeps the original as the main location, not the copy', async () => {
    const original = await payload.create({
      collection: 'locations',
      data: {
        main: true,
        name: `Main ${stamp}`,
        slug: `main-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    expect((await getMainLocation(payload))?.id).toBe(original.id)

    const copy = await payload.duplicate({
      collection: 'locations',
      id: original.id,
      overrideAccess: true,
    })
    expect(copy.id).not.toBe(original.id)

    const reread = (id: number | string) =>
      payload.findByID({
        collection: 'locations',
        depth: 0,
        id,
        overrideAccess: true,
      }) as Promise<{ main?: boolean | null }>
    const mains = await payload.find({
      collection: 'locations',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      where: { main: { equals: true } },
    })
    expect({
      copyMain: (await reread(copy.id)).main,
      mainLocation: (await getMainLocation(payload))?.id,
      mains: mains.docs.map(({ id }) => id),
      originalMain: (await reread(original.id)).main,
    }).toEqual({
      copyMain: false,
      mainLocation: original.id,
      mains: [original.id],
      originalMain: true,
    })
  })
})
