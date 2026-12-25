import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getSearchResults } from '../../src/search/get-search-results'
import {
  SYNC_INDEXED_NAMES_TASK,
  syncIndexedNames,
} from '../../src/search/sync'

/**
 * A post's index row copies its byline's names and its tags' titles. The
 * copy follows the biography and the tag: a rename, a delete and an
 * unpublish reach the row through a queued job, a save that changes
 * nothing the row copies queues none, and a biography that is not
 * published is never in it.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now()
let serial = 0
/** A word no other test uses, so a search for it finds this test's post alone. */
const unique = (word: string) => `${word}${stamp}x${(serial += 1)}`

const biography = (name: string, status: 'draft' | 'published') =>
  payload.create({
    collection: 'biographies',
    data: { _status: status, name } as never,
    draft: status === 'draft',
    overrideAccess: true,
  })

/** A post's body, a sentence long. */
const STORY = {
  root: {
    children: [
      {
        children: [{ text: 'A story.', type: 'text', version: 1 }],
        type: 'paragraph',
        version: 1,
      },
    ],
    type: 'root',
    version: 1,
  },
}

const post = (data: { byline?: unknown[]; tags?: unknown[] }) =>
  payload.create({
    collection: 'posts',
    data: {
      _status: 'published',
      content: STORY,
      slug: unique('post-'),
      title: unique('Post '),
      ...data,
    } as never,
    overrideAccess: true,
  })

/** The post's index row, read in English with no fallback. */
const getRow = async (id: number | string) => {
  const { docs } = await payload.find({
    collection: 'search' as never,
    depth: 0,
    fallbackLocale: false as never,
    locale: 'en',
    overrideAccess: true,
    where: { 'doc.value': { equals: id } },
  })
  expect(docs).toHaveLength(1)
  return docs[0] as unknown as {
    authorNames?: null | string
    tags?: { tagId?: string; title?: string }[]
    updatedAt: string
  }
}

type SyncJob = {
  id: number | string
  input: {
    collection?: null | string
    documents?: { collection: string; id: number | string }[] | null
    id?: null | number | string
  }
}

/** The sync jobs not yet run. */
const pending = async (): Promise<SyncJob[]> =>
  (
    await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      where: {
        and: [
          { taskSlug: { equals: SYNC_INDEXED_NAMES_TASK } },
          { completedAt: { exists: false } },
        ],
      },
    })
  ).docs as unknown as SyncJob[]

/** The sync jobs not yet run that name a document, as the saved one or among those to sync. */
const queuedFor = async (id: number | string) =>
  (await pending()).filter(
    ({ input }) =>
      input.id === id || input.documents?.some((each) => each.id === id),
  )

/** Runs every sync job not yet run, as a site's queue does, and expects each to succeed. */
const runSyncs = async () => {
  for (const job of await pending()) {
    const ran = await payload.jobs.runByID({
      id: job.id,
      overrideAccess: true,
      silent: true,
    })
    expect(ran.jobStatus?.[job.id]?.status).toBe('success')
  }
}

/**
 * The posts an anonymous reader's search for a name finds; the biography's
 * own page, a hit of its own, is left out.
 */
const found = async (name: string) =>
  (await getSearchResults({ locale: 'en', payload, query: name })).filter(
    (hit) => hit.collection === 'posts',
  ).length

describe('a published biography', () => {
  it('is found itself, under People, at its page', async () => {
    const name = unique('Cleo')
    const person = await biography(name, 'published')
    const hits = (
      await getSearchResults({ locale: 'en', payload, query: name })
    ).filter((hit) => hit.collection === 'biographies')
    expect(hits).toMatchObject([
      {
        href: `/en/people/${person.slug}`,
        label: 'content.search.groups.people',
        title: name,
      },
    ])
  })
})

describe('a post’s index row and its byline’s biographies', () => {
  it('renaming a biography renames it in the row', async () => {
    const before = unique('Ana')
    const after = unique('Bea')
    const person = await biography(before, 'published')
    const { id } = await post({ byline: [person.id] })
    expect((await getRow(id)).authorNames).toBe(before)

    await payload.update({
      collection: 'biographies',
      data: { _status: 'published', name: after } as never,
      id: person.id,
      overrideAccess: true,
    })
    // The save leaves the row to the job.
    expect((await getRow(id)).authorNames).toBe(before)
    expect(await queuedFor(person.id)).toHaveLength(1)
    await runSyncs()

    expect((await getRow(id)).authorNames).toBe(after)
    expect(await found(before)).toBe(0)
    expect(await found(after)).toBe(1)
  })

  it('deleting a biography takes its name out of the row', async () => {
    const name = unique('Cleo')
    const person = await biography(name, 'published')
    const { id } = await post({ byline: [person.id] })
    expect(await found(name)).toBe(1)

    await payload.delete({
      collection: 'biographies',
      id: person.id,
      overrideAccess: true,
    })
    // The delete leaves the row to the job.
    expect((await getRow(id)).authorNames).toBe(name)
    expect(await queuedFor(id)).toHaveLength(1)
    await runSyncs()

    expect((await getRow(id)).authorNames ?? '').toBe('')
    expect(await found(name)).toBe(0)
  })

  it('a biography never published is not in the row', async () => {
    const name = unique('Dara')
    const person = await biography(name, 'draft')
    const { id } = await post({ byline: [person.id] })

    expect((await getRow(id)).authorNames ?? '').toBe('')
    expect(await found(name)).toBe(0)
  })

  it('unpublishing a biography takes its name out of the row', async () => {
    const name = unique('Eli')
    const person = await biography(name, 'published')
    const { id } = await post({ byline: [person.id] })
    expect(await found(name)).toBe(1)

    await payload.update({
      collection: 'biographies',
      data: { _status: 'draft' } as never,
      id: person.id,
      overrideAccess: true,
    })
    await runSyncs()

    expect((await getRow(id)).authorNames ?? '').toBe('')
    expect(await found(name)).toBe(0)
  })

  it('unpublishing a biography with a draft pending takes its name out of the row', async () => {
    const name = unique('Hana')
    const person = await biography(name, 'published')
    const { id } = await post({ byline: [person.id] })
    await payload.update({
      collection: 'biographies',
      data: { role: 'Editor' } as never,
      draft: true,
      id: person.id,
      overrideAccess: true,
    })

    await payload.update({
      collection: 'biographies',
      data: { _status: 'draft' } as never,
      id: person.id,
      overrideAccess: true,
    })
    expect(await queuedFor(person.id)).toHaveLength(1)
    await runSyncs()

    expect((await getRow(id)).authorNames ?? '').toBe('')
    expect(await found(name)).toBe(0)
  })

  it('publishing a renamed draft renames it in the row', async () => {
    const person = await biography(unique('Ivo'), 'published')
    const { id } = await post({ byline: [person.id] })
    const after = unique('Jun')
    await payload.update({
      collection: 'biographies',
      data: { name: after } as never,
      draft: true,
      id: person.id,
      overrideAccess: true,
    })

    // The publish sends no name: the draft read before it already holds it.
    await payload.update({
      collection: 'biographies',
      data: { _status: 'published' } as never,
      id: person.id,
      overrideAccess: true,
    })
    await runSyncs()

    expect((await getRow(id)).authorNames).toBe(after)
  })

  it('a biography published again with the same name queues no sync', async () => {
    const name = unique('Kai')
    const person = await biography(name, 'published')
    const { id } = await post({ byline: [person.id] })

    await payload.update({
      collection: 'biographies',
      data: { _status: 'published', role: 'Editor' } as never,
      id: person.id,
      overrideAccess: true,
    })

    expect(await queuedFor(person.id)).toEqual([])
    expect((await getRow(id)).authorNames).toBe(name)
  })

  it('a draft saved over a published biography leaves the row as it was', async () => {
    const name = unique('Faye')
    const person = await biography(name, 'published')
    const { id } = await post({ byline: [person.id] })

    await payload.update({
      collection: 'biographies',
      data: { name: unique('Gil') } as never,
      draft: true,
      id: person.id,
      overrideAccess: true,
    })

    expect(await queuedFor(person.id)).toEqual([])
    expect((await getRow(id)).authorNames).toBe(name)
  })
})

describe('a post’s index row and its tags', () => {
  it('renaming a tag renames it in the row', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: { title: unique('Garden') } as never,
      overrideAccess: true,
    })
    const { id } = await post({ tags: [tag.id] })
    const before = (await getRow(id)).tags?.map((each) => each.title)
    const after = unique('Orchard')

    await payload.update({
      collection: 'tags',
      data: { title: after } as never,
      id: tag.id,
      overrideAccess: true,
    })
    // The save leaves the row to the job.
    expect((await getRow(id)).tags?.map((each) => each.title)).toEqual(before)
    expect(await queuedFor(tag.id)).toHaveLength(1)
    await runSyncs()

    expect((await getRow(id)).tags?.map((each) => each.title)).toEqual([after])
  })

  it('deleting a tag takes it out of the row', async () => {
    const title = unique('Harvest')
    const tag = await payload.create({
      collection: 'tags',
      data: { title } as never,
      overrideAccess: true,
    })
    const { id } = await post({ tags: [tag.id] })

    await payload.delete({
      collection: 'tags',
      id: tag.id,
      overrideAccess: true,
    })
    // The delete leaves the row to the job.
    expect((await getRow(id)).tags?.map((each) => each.title)).toEqual([title])
    expect(await queuedFor(id)).toHaveLength(1)
    await runSyncs()

    expect((await getRow(id)).tags ?? []).toEqual([])
  })

  it('a tag saved with the same title queues no sync', async () => {
    const title = unique('Meadow')
    const tag = await payload.create({
      collection: 'tags',
      data: { title } as never,
      overrideAccess: true,
    })
    const { id } = await post({ tags: [tag.id] })
    const { updatedAt } = await getRow(id)

    await payload.update({
      collection: 'tags',
      data: { slug: unique('meadow-') } as never,
      id: tag.id,
      overrideAccess: true,
    })

    expect(await queuedFor(tag.id)).toEqual([])
    expect((await getRow(id)).updatedAt).toBe(updatedAt)
  })
})

describe('the sync job', () => {
  it('past its time budget, leaves the rest to a new job', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: { title: unique('Copse') } as never,
      overrideAccess: true,
    })
    const first = await post({ tags: [tag.id] })
    const second = await post({ tags: [tag.id] })
    const after = unique('Spinney')
    await payload.update({
      collection: 'tags',
      data: { title: after } as never,
      id: tag.id,
      overrideAccess: true,
    })
    for (const job of await queuedFor(tag.id)) {
      await payload.delete({
        collection: 'payload-jobs',
        id: job.id,
        overrideAccess: true,
      })
    }

    const req = await createPayloadRequest({ payload })
    expect(
      await syncIndexedNames({ collection: 'tags', id: tag.id }, req, 0),
    ).toBe(1)
    const [rest, ...more] = await pending()
    expect(more).toEqual([])
    expect(rest?.input.documents).toHaveLength(1)
    await runSyncs()

    for (const { id } of [first, second]) {
      expect((await getRow(id)).tags?.map((each) => each.title)).toEqual([
        after,
      ])
    }
  })
})
