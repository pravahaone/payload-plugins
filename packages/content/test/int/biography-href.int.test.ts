import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getBiographyHref } from '../../src/server/biographies'
import { createSitemap } from '../../src/server/sitemap'

/**
 * Where a byline sends a reader for each biography: where the biography's
 * link says, else the biography's own page.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const person = (slug: string, link: Record<string, unknown>) =>
  payload.create({
    collection: 'biographies',
    data: { _status: 'published', link, name: slug, slug } as never,
    depth: 1,
    overrideAccess: true,
  })

describe('a biography’s address', () => {
  it('is its own page, or where its link sends the reader', async () => {
    const about = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        slug: `about-${stamp}`,
        title: 'About',
      } as never,
      overrideAccess: true,
    })
    const own = await person(`own-${stamp}`, { type: 'none' })
    const page = await person(`page-${stamp}`, { page: about.id, type: 'page' })
    const url = await person(`url-${stamp}`, {
      type: 'url',
      url: 'https://example.org/ana',
    })

    expect(getBiographyHref(payload, own, 'es')).toBe(`/es/people/own-${stamp}`)
    expect(getBiographyHref(payload, page, 'en')).toBe(`/en/about-${stamp}`)
    expect(getBiographyHref(payload, url, 'en')).toBe('https://example.org/ana')
    // A path of the site is in the reader's language, as every link to one is.
    const path = await person(`path-${stamp}`, {
      type: 'url',
      url: '/about/ana',
    })
    expect(getBiographyHref(payload, path, 'es')).toBe('/es/about/ana')
    // Read without its slug, a biography has no address to give.
    expect(getBiographyHref(payload, { name: 'Ana' }, 'en')).toBeUndefined()
  })

  it('is in search and the sitemap unless its link leads to a page', async () => {
    const page = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        slug: `longer-${stamp}`,
        title: 'Longer',
      } as never,
      overrideAccess: true,
    })
    const people = {
      linked: await person(`linked-${stamp}`, { page: page.id, type: 'page' }),
      plain: await person(`plain-${stamp}`, { type: 'none' }),
      typed: await person(`typed-${stamp}`, {
        type: 'url',
        url: `/people/typed-${stamp}`,
      }),
      unchosen: await person(`unchosen-${stamp}`, { type: 'page' }),
    }
    const listed = async () => {
      const urls = (await createSitemap(async () => payload)()).map(
        ({ url }) => url,
      )
      const { docs } = await payload.find({
        collection: 'search' as never,
        depth: 0,
        overrideAccess: true,
        pagination: false,
      })
      const rows = docs as unknown as { doc: { value: unknown } }[]
      return Object.entries(people).flatMap(([name, { id, slug }]) => [
        ...(urls.some((url) => url.endsWith(`/en/people/${slug}`))
          ? [`${name} in the sitemap`]
          : []),
        ...(rows.some(({ doc }) => doc.value === id)
          ? [`${name} in search`]
          : []),
      ])
    }
    const others = ['plain', 'typed', 'unchosen'].flatMap((name) => [
      `${name} in the sitemap`,
      `${name} in search`,
    ])
    expect(await listed()).toEqual(others)

    // Linked to the page later, it leaves both.
    await payload.update({
      collection: 'biographies',
      data: {
        _status: 'published',
        link: { page: page.id, type: 'page' },
      } as never,
      id: people.plain.id,
      overrideAccess: true,
    })
    expect(await listed()).toEqual(others.slice(2))
  })
})
