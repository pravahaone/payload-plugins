import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * When a parent with more than 500 children is renamed, `syncChildPaths`
 * moves every child to the new path.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const CHILDREN = 501

const page = (data: Record<string, unknown>) =>
  payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      ...data,
    } as never,
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a parent with more than 500 children', () => {
  it('carries every child to the new path when the parent is renamed', async () => {
    const parent = await page({ title: `Many ${stamp}` })
    const oldBase = parent.path as string
    for (let i = 0; i < CHILDREN; i++) {
      await page({ parent: parent.id, title: `child ${i}` })
    }
    await payload.update({
      collection: 'pages',
      data: { slug: `many-moved-${stamp}` } as never,
      id: parent.id,
      overrideAccess: true,
    })
    const { docs } = await payload.find({
      collection: 'pages',
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      select: { path: true },
      where: { parent: { equals: parent.id } },
    })
    expect(docs.length, 'children found').toBe(CHILDREN)
    const stale = docs.filter(
      (d) => !(d.path as string).startsWith(`many-moved-${stamp}/`),
    )
    expect
      .soft(
        stale.length,
        `children still under the old path ${oldBase}/ after the rename`,
      )
      .toBe(0)
  }, 600_000)
})
