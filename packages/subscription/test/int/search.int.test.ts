import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  type Payload,
  type PayloadRequest,
} from 'payload'

import config from '../../dev/content.config'

/**
 * An email-only post has no page, so the content plugin's search index has
 * no row for it: not after a save, not after a reindex, and not after a
 * save of a tag it lists, which syncs the rows of the posts that list it.
 */

let payload: Payload
let reindexer: unknown

beforeAll(async () => {
  payload = await getPayload({ config })
  reindexer = await payload.create({
    collection: 'users',
    data: {
      email: `reindexer-${Date.now().toString(36)}@example.test`,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now()
let serial = 0
const unique = (word: string) => `${word}-${stamp}-${(serial += 1)}`

type Visibility = 'both' | 'email' | 'web' | null

const tag = () =>
  payload.create({
    collection: 'tags',
    data: { slug: unique('tag'), title: unique('Tag') } as never,
    overrideAccess: true,
  })

const post = (visibility: Visibility, tags: unknown[]) =>
  payload.create({
    collection: 'posts',
    data: {
      _status: 'published',
      content: {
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
      },
      slug: unique('post'),
      tags,
      title: unique('Post'),
      newsletter: { visibility },
    } as never,
    overrideAccess: true,
  })

/** How many index rows a document has. */
const getRows = async (id: number | string) =>
  (
    await payload.count({
      collection: 'search' as never,
      overrideAccess: true,
      where: { 'doc.value': { equals: id } },
    })
  ).totalDocs

/**
 * Removes a document's index rows, so a later step is seen to write one
 * and not merely to leave one from the save.
 */
const dropRows = (id: number | string) =>
  payload.delete({
    collection: 'search' as never,
    overrideAccess: true,
    where: { 'doc.value': { equals: id } },
  })

/** Runs the admin's Reindex for posts, as staff. */
const reindexPosts = async () => {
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
  req.json = async () => ({ collections: ['posts'] })
  const response = await reindex!.handler(req)
  expect(response.status).toBe(200)
}

/** Saves a tag again under a new title. */
const renameTag = (id: number | string) =>
  payload.update({
    collection: 'tags',
    data: { title: unique('Renamed') } as never,
    id,
    overrideAccess: true,
  })

describe('an email-only post and the search index', () => {
  it('has no row after a save', async () => {
    const { id } = await post('email', [])
    expect(await getRows(id)).toBe(0)
  })

  it('has no row after a reindex', async () => {
    const { id } = await post('email', [])
    await dropRows(id)
    await reindexPosts()
    expect(await getRows(id)).toBe(0)
  })

  it('has no row after a save of a tag it lists', async () => {
    const listed = await tag()
    const { id } = await post('email', [listed.id])
    await dropRows(id)
    await renameTag(listed.id)
    expect(await getRows(id)).toBe(0)
  })

  it('a post on the web keeps its row through all three', async () => {
    const listed = await tag()
    const both = await post('both', [listed.id])
    const web = await post('web', [listed.id])
    const unset = await post(null, [listed.id])
    expect(
      (unset as { newsletter?: { visibility?: unknown } }).newsletter
        ?.visibility,
    ).toBeNull()
    for (const { id } of [both, web, unset]) expect(await getRows(id)).toBe(1)
    await reindexPosts()
    for (const { id } of [both, web, unset]) expect(await getRows(id)).toBe(1)
    await renameTag(listed.id)
    for (const { id } of [both, web, unset]) expect(await getRows(id)).toBe(1)
  })

  it('a post moved to email only loses its row, and back gets it again', async () => {
    const { id } = await post('both', [])
    expect(await getRows(id)).toBe(1)
    await payload.update({
      collection: 'posts',
      data: { newsletter: { visibility: 'email' } } as never,
      id,
      overrideAccess: true,
    })
    expect(await getRows(id)).toBe(0)
    await payload.update({
      collection: 'posts',
      data: { newsletter: { visibility: 'both' } } as never,
      id,
      overrideAccess: true,
    })
    expect(await getRows(id)).toBe(1)
  })
})
