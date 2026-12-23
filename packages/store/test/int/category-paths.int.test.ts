import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * The paths Payload's `hierarchy` computes for a nested category,
 * `_h_slugPath` and `_h_titlePath`, read back with `computeHierarchyPaths`.
 * Both are virtual: nothing is stored, each answer walks the parent chain.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const category = (name: string, parent?: string) =>
  payload.create({
    collection: 'categories',
    context: { computeHierarchyPaths: true },
    data: {
      slug: `${name}-${stamp}`,
      title: `Paths ${name}`,
      ...(parent === undefined ? {} : { parent }),
    } as never,
    depth: 0,
    overrideAccess: true,
  })

describe('category paths', () => {
  it('a read answers the whole chain of slugs and titles', async () => {
    const books = await category('books')
    const guides = await category('guides', books.id)
    const walking = await category('walking', guides.id)

    const read = await payload.findByID({
      collection: 'categories',
      context: { computeHierarchyPaths: true },
      depth: 0,
      id: walking.id,
    })

    expect(read._h_slugPath).toBe(
      `books-${stamp}/guides-${stamp}/walking-${stamp}`,
    )
    expect(read._h_titlePath).toBe('Paths books/Paths guides/Paths walking')
  })

  it('⚠️ a create that asks for the paths names its parent by id (Payload 4.0.0-beta.15)', async () => {
    // Payload's parent check reads the parent with only `parent` selected and
    // caches that read's paths, so the answer names the parent by its id.
    // When this fails Payload has fixed it: drop this test and the
    // `test.fail` in the starter's product-hierarchy.e2e.spec.ts.
    const books = await category('books-c')
    const guides = await category('guides-c', books.id)
    const walking = await category('walking-c', guides.id)

    expect(walking._h_slugPath).toBe(
      `books-c-${stamp}/${guides.id}/walking-c-${stamp}`,
    )
    expect(walking._h_titlePath).toBe(
      `Paths books-c/${guides.id}/Paths walking-c`,
    )
  })
})
