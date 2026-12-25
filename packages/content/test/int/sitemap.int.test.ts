import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { createSitemap } from '../../src/server/sitemap'

/**
 * The sitemap against a real database: a published page in every language
 * the site has, each entry naming the same set, itself included, and
 * `x-default` for the default language; a draft nowhere. (Which languages a
 * document was written in is the translate module's bookkeeping, which this
 * package's dev config does not install; there every language is listed.)
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const page = (slug: string, status: 'draft' | 'published') =>
  payload.create({
    collection: 'pages',
    data: {
      _status: status,
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      slug,
      title: slug,
    } as never,
    draft: status === 'draft',
    overrideAccess: true,
  })

const biography = (slug: string, status: 'draft' | 'published') =>
  payload.create({
    collection: 'biographies',
    data: { _status: status, name: slug, slug } as never,
    draft: status === 'draft',
    overrideAccess: true,
  })

describe('the sitemap', () => {
  it('lists a published biography at its page, in every language', async () => {
    await biography(`person-${stamp}`, 'published')
    await biography(`unready-${stamp}`, 'draft')
    const entries = await createSitemap(async () => payload)()
    expect(
      entries
        .filter((entry) => entry.url.endsWith(`/person-${stamp}`))
        .map((entry) => new URL(entry.url).pathname)
        .sort(),
    ).toEqual([`/en/people/person-${stamp}`, `/es/people/person-${stamp}`])
    expect(
      entries.some((entry) => entry.url.includes(`unready-${stamp}`)),
    ).toBe(false)
  })

  it('lists a published page in every language, each naming the whole set', async () => {
    await page(`listed-${stamp}`, 'published')
    await page(`drafted-${stamp}`, 'draft')
    const entries = await createSitemap(async () => payload)()

    const listed = entries.filter((entry) =>
      entry.url.endsWith(`/listed-${stamp}`),
    )
    expect(listed.map((entry) => new URL(entry.url).pathname).sort()).toEqual(
      [`/en/listed-${stamp}`, `/es/listed-${stamp}`].sort(),
    )
    for (const entry of listed) {
      const languages = entry.alternates?.languages as Record<string, string>
      expect(Object.keys(languages).sort()).toEqual(['en', 'es', 'x-default'])
      expect(languages['x-default']).toBe(languages.en)
      expect(Object.values(languages)).toContain(entry.url)
    }
    expect(
      entries.some((entry) => entry.url.includes(`drafted-${stamp}`)),
    ).toBe(false)
  })
})
