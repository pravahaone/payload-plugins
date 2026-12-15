import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * A page published in the default language is there in every other, in
 * the words of the language it falls back to (the default one, in this
 * config), until it is published in that language too; search does not
 * fall back. Payload keeps status per language, so the read rule has to
 * say so.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now()

const asVisitor = (id: number | string, locale: 'en' | 'es') =>
  payload.find({
    collection: 'pages',
    depth: 0,
    locale,
    overrideAccess: false,
    where: { id: { equals: id } },
  })

describe('a page published in the default language', () => {
  it('is read by a visitor in another language, in the default language’s words', async () => {
    const page = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        title: `Visiting hours ${stamp}`,
      } as never,
      locale: 'en',
      overrideAccess: true,
    })
    const spanish = await asVisitor(page.id, 'es')
    expect(spanish.docs.map((doc) => doc.title)).toEqual([
      `Visiting hours ${stamp}`,
    ])

    // Published in Spanish too: its own words now.
    await payload.update({
      collection: 'pages',
      data: {
        _status: 'published',
        title: `Horario de visita ${stamp}`,
      } as never,
      id: page.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect((await asVisitor(page.id, 'es')).docs[0]?.title).toBe(
      `Horario de visita ${stamp}`,
    )
    expect((await asVisitor(page.id, 'en')).docs[0]?.title).toBe(
      `Visiting hours ${stamp}`,
    )
  })

  it('stays unread in every language while it is a draft in the default one', async () => {
    const draft = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        title: `Not yet ${stamp}`,
      } as never,
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })
    expect((await asVisitor(draft.id, 'es')).totalDocs).toBe(0)
    expect((await asVisitor(draft.id, 'en')).totalDocs).toBe(0)
  })
})

describe('search, which does not fall back', () => {
  it('finds a page in the language it exists in and in no other, by title or by slug', async () => {
    const { getSearchResults, getPaletteResults } =
      await import('../../src/search/get-search-results')
    const word = `zephyranth${stamp}`
    await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        slug: `${word}-slug`,
        title: `The ${word} garden`,
      } as never,
      locale: 'en',
      overrideAccess: true,
    })

    for (const search of [getSearchResults, getPaletteResults]) {
      const english = await search({ locale: 'en', payload, query: word })
      expect(
        english.map((hit) => hit.title),
        search.name,
      ).toEqual([`The ${word} garden`])
      // Not the default language's words under another language's address.
      expect(
        await search({ locale: 'es', payload, query: word }),
        search.name,
      ).toEqual([])
    }
    // What the default language holds is counted for the other one to name.
    const { countSearchResults } =
      await import('../../src/search/get-search-results')
    expect(
      await countSearchResults({ locale: 'en', payload, query: word }),
    ).toBe(1)
    expect(
      await countSearchResults({ locale: 'es', payload, query: word }),
    ).toBe(0)
  })
})
