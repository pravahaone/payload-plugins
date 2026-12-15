import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  type Payload,
  type PayloadRequest,
} from 'payload'

import config from '../../dev/payload.config'

/**
 * The search index keeps each language where the document is published in
 * it, in that language's words, through a save, an unpublish, a publish of
 * every language at once and a reindex.
 */

let payload: Payload
let reindexer: unknown

beforeAll(async () => {
  payload = await getPayload({ config })
  reindexer = await payload.create({
    collection: 'users',
    data: {
      email: `reindexer-${Date.now().toString(36)}@example.test`,
      grants: [{ note: 'test', role: 'superuser' }],
      name: 'Reindexer',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now()

/** A page with nothing in it but its title. */
const page = (title: string, status: 'draft' | 'published') =>
  ({
    _status: status,
    hero: { type: 'none' },
    layout: [{ blockType: 'content', columns: [] }],
    title,
  }) as never

/** The index rows for a document, and their title in one language with no fallback. */
const indexed = async (id: number | string, locale: 'en' | 'es') => {
  const { docs } = await payload.find({
    collection: 'search' as never,
    depth: 0,
    fallbackLocale: false as never,
    locale,
    overrideAccess: true,
    where: { 'doc.value': { equals: id } },
  })
  return {
    rows: docs.length,
    title: (docs[0] as { title?: null | string } | undefined)?.title ?? null,
  }
}

/** Runs the admin's Reindex for pages, as a superuser. */
const reindexPages = async () => {
  const search = (
    payload.collections as Record<
      string,
      { config: { endpoints?: unknown } } | undefined
    >
  ).search
  const endpoints = (search?.config.endpoints || []) as Array<{
    handler: (req: PayloadRequest) => Promise<Response>
    path: string
  }>
  const reindex = endpoints.find((entry) => entry.path === '/reindex')
  const req = await createPayloadRequest({
    payload,
    user: reindexer as never,
  })
  req.json = async () => ({ collections: ['pages'] })
  const response = await reindex!.handler(req)
  expect(response.status).toBe(200)
}

describe('the search index, language by language', () => {
  it('a reindex writes each language where it is published, in its own words', async () => {
    const english = await payload.create({
      collection: 'pages',
      data: page(`Only English ${stamp}`, 'published'),
      locale: 'en',
      overrideAccess: true,
    })
    const both = await payload.create({
      collection: 'pages',
      data: page(`In both ${stamp}`, 'published'),
      locale: 'en',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'pages',
      data: page(`En los dos ${stamp}`, 'published'),
      id: both.id,
      locale: 'es',
      overrideAccess: true,
    })

    await reindexPages()

    expect(await indexed(english.id, 'en')).toEqual({
      rows: 1,
      title: `Only English ${stamp}`,
    })
    expect((await indexed(english.id, 'es')).title).toBeNull()
    expect((await indexed(both.id, 'es')).title).toBe(`En los dos ${stamp}`)
    expect((await indexed(both.id, 'en')).title).toBe(`In both ${stamp}`)
  })

  it('unpublishing one language leaves the others', async () => {
    const doc = await payload.create({
      collection: 'pages',
      data: page(`Kept in English ${stamp}`, 'published'),
      locale: 'en',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'pages',
      data: page(`Retirado ${stamp}`, 'published'),
      id: doc.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect((await indexed(doc.id, 'es')).title).toBe(`Retirado ${stamp}`)

    await payload.update({
      collection: 'pages',
      data: { _status: 'draft' } as never,
      id: doc.id,
      locale: 'es',
      overrideAccess: true,
    })

    expect(await indexed(doc.id, 'en')).toEqual({
      rows: 1,
      title: `Kept in English ${stamp}`,
    })
    expect((await indexed(doc.id, 'es')).title).toBeNull()
  })

  it('a document published in another language alone survives a reindex', async () => {
    const doc = await payload.create({
      collection: 'pages',
      data: page(`Draft in English ${stamp}`, 'draft'),
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'pages',
      data: page(`Solo en español ${stamp}`, 'published'),
      id: doc.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect((await indexed(doc.id, 'es')).title).toBe(`Solo en español ${stamp}`)

    await reindexPages()

    expect(await indexed(doc.id, 'es')).toEqual({
      rows: 1,
      title: `Solo en español ${stamp}`,
    })
    expect((await indexed(doc.id, 'en')).title).toBeNull()
  })

  it('publishing every language at once indexes each', async () => {
    const doc = await payload.create({
      collection: 'pages',
      data: page(`Both drafts ${stamp}`, 'draft'),
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'pages',
      data: page(`Ambos borradores ${stamp}`, 'draft'),
      draft: true,
      id: doc.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect((await indexed(doc.id, 'en')).rows).toBe(0)

    await payload.update({
      collection: 'pages',
      data: { _status: 'published' } as never,
      id: doc.id,
      locale: 'en',
      overrideAccess: true,
      publishAllLocales: true,
    })

    expect((await indexed(doc.id, 'en')).title).toBe(`Both drafts ${stamp}`)
    expect((await indexed(doc.id, 'es')).title).toBe(
      `Ambos borradores ${stamp}`,
    )
  })

  it('a language with no words of its own is not published with the rest', async () => {
    const doc = await payload.create({
      collection: 'pages',
      data: page(`English words only ${stamp}`, 'draft'),
      draft: true,
      locale: 'en',
      overrideAccess: true,
    })
    // Payload checks every language before it publishes them all.
    await expect(
      payload.update({
        collection: 'pages',
        data: { _status: 'published' } as never,
        id: doc.id,
        locale: 'en',
        overrideAccess: true,
        publishAllLocales: true,
      }),
    ).rejects.toMatchObject({
      data: {
        errors: [expect.objectContaining({ locale: 'es', path: 'title' })],
      },
    })

    expect((await indexed(doc.id, 'en')).rows).toBe(0)
    expect((await indexed(doc.id, 'es')).rows).toBe(0)
  })

  it('a language a document left is not searched by the words it had', async () => {
    const { getSearchResults, countSearchResults } =
      await import('../../src/search/get-search-results')
    const word = `zarzamora${stamp}`
    const doc = await payload.create({
      collection: 'pages',
      data: page(`Berries ${stamp}`, 'published'),
      locale: 'en',
      overrideAccess: true,
    })
    await payload.update({
      collection: 'pages',
      data: {
        ...(page(`Moras ${stamp}`, 'published') as object),
        meta: { description: `Con ${word}` },
      } as never,
      id: doc.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect(
      (await getSearchResults({ locale: 'es', payload, query: word })).map(
        (hit) => hit.title,
      ),
    ).toEqual([`Moras ${stamp}`])

    await payload.update({
      collection: 'pages',
      data: { _status: 'draft' } as never,
      id: doc.id,
      locale: 'es',
      overrideAccess: true,
    })

    expect(
      await getSearchResults({ locale: 'es', payload, query: word }),
    ).toEqual([])
    expect(
      await countSearchResults({ locale: 'es', payload, query: word }),
    ).toBe(0)
  })
})

describe('a draft saved over a draft', () => {
  it('leaves the index alone: the published version is all it holds', async () => {
    const doc = (await payload.create({
      collection: 'pages',
      data: page(`Kept in the index ${stamp}`, 'published'),
      locale: 'en',
      overrideAccess: true,
    })) as { id: number | string }
    const getRow = async () =>
      (
        await payload.find({
          collection: 'search' as never,
          depth: 0,
          locale: 'en',
          overrideAccess: true,
          where: { 'doc.value': { equals: doc.id } },
        })
      ).docs[0] as { title?: string; updatedAt?: string } | undefined
    const draft = (title: string) =>
      payload.update({
        autosave: true,
        collection: 'pages',
        data: { title } as never,
        draft: true,
        id: doc.id,
        locale: 'en',
        overrideAccess: true,
      })
    await draft(`First draft words ${stamp}`)
    const before = await getRow()
    await draft(`Second draft words ${stamp}`)
    const after = await getRow()
    expect(after?.title).toBe(`Kept in the index ${stamp}`)
    expect(after?.updatedAt).toBe(before?.updatedAt)
  })
})

describe('an unpublish after a draft was saved', () => {
  it('⚠️ takes the page OUT of the index, the draft saved before it notwithstanding', async () => {
    const doc = (await payload.create({
      collection: 'pages',
      data: page(`Withdrawn after edits ${stamp}`, 'published'),
      locale: 'en',
      overrideAccess: true,
    })) as { id: number | string }
    expect((await indexed(doc.id, 'en')).rows).toBe(1)
    await payload.update({
      autosave: true,
      collection: 'pages',
      data: { title: `Edited, not published ${stamp}` } as never,
      draft: true,
      id: doc.id,
      locale: 'en',
      overrideAccess: true,
    })
    expect((await indexed(doc.id, 'en')).rows).toBe(1)
    // What the admin's Unpublish sends: the status, and no draft flag.
    await payload.update({
      collection: 'pages',
      data: { _status: 'draft' } as never,
      id: doc.id,
      locale: 'en',
      overrideAccess: true,
    })
    expect((await indexed(doc.id, 'en')).rows).toBe(0)
  })
})
