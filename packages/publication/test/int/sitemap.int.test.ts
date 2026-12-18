import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { createContentServer } from '@pravahaone/payload-content/server'

import config from '../../dev/payload.config'
import { body, heading, paragraph } from '../fixtures'

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the sitemap of a site with publications', () => {
  it('lists a public chapter at its own address, under its publication', async () => {
    const publication = await payload.create({
      collection: 'publications',
      data: {
        _status: 'published',
        access: 'public',
        kind: 'periodical',
        slug: `spring-${stamp}`,
        title: 'Spring',
      } as never,
      overrideAccess: true,
    })
    const entry = await payload.create({
      collection: 'publication-entries',
      data: {
        _status: 'published',
        body: body(
          heading('h2', 'Editorial'),
          paragraph({ format: 0, text: 'Hello.', type: 'text', version: 1 }),
        ),
        publication: publication.id,
        slug: `editorial-${stamp}`,
        title: 'Editorial',
      } as never,
      overrideAccess: true,
    })
    const { sitemap } = createContentServer(async () => payload)
    const urls = (await sitemap()).map((row) => new URL(row.url).pathname)
    // Control: the publication itself is listed, and the entry is there
    // (under some address).
    expect(urls).toContain(`/en/publications/spring-${stamp}`)
    const listed = urls.filter((url) => url.includes(`editorial-${stamp}`))
    expect(
      listed.length,
      `entry ${String(entry.id)} not in the sitemap`,
    ).toBeGreaterThan(0)
    // The reader's route is publications/[slug]/[...path].
    expect(listed.sort()).toEqual([
      `/en/publications/spring-${stamp}/editorial-${stamp}`,
      `/es/publications/spring-${stamp}/editorial-${stamp}`,
    ])
  })
})
