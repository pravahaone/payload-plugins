import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildEditorState } from '@payloadcms/richtext-lexical'
import {
  getPayload,
  type Payload,
  type PayloadRequest,
  type Where,
} from 'payload'

import config from '../../dev/payload.config'
import { createFeeds } from '../../src/server/feeds'

type Person = NonNullable<PayloadRequest['user']>

let payload: Payload
let editor: Person
let member: Person
let page: { id: number | string }
let post: { id: number | string }
let linking: { id: number | string }

const stamp = Date.now()
/** A word only the notes hold, looked for in whatever is returned. */
const SECRET = `ziggurat${stamp}`

const text = (value: string) =>
  buildEditorState({
    nodes: [
      {
        children: [{ format: 0, text: value, type: 'text', version: 1 }],
        direction: null,
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
      } as never,
    ],
  })

const createUser = (name: string, roles: string[]) =>
  payload.create({
    collection: 'users',
    data: {
      email: `${name}-${stamp}@example.com`,
      grants: roles.map((role) => ({ role })),
      password: 'a password for the test',
    } as never,
    overrideAccess: true,
  }) as Promise<Person>

const createDocument = (collection: 'pages' | 'posts', data: object) =>
  payload.create({
    collection,
    data: {
      _status: 'published',
      note: `Ask before you change this: ${SECRET}.`,
      ...(collection === 'pages'
        ? {
            hero: { type: 'none' },
            layout: [{ blockType: 'content', columns: [] }],
          }
        : { content: text('The text.') }),
      ...data,
    } as never,
    locale: 'en',
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
  editor = await createUser('note-editor', ['content:editor'])
  member = await createUser('note-member', [])
  page = await createDocument('pages', { title: `Noted page ${stamp}` })
  await createDocument('pages', {
    parent: page.id,
    title: `Child page ${stamp}`,
  })
  post = await createDocument('posts', { title: `Noted post ${stamp}` })
  linking = await createDocument('posts', { title: `Linking post ${stamp}` })
  await payload.update({
    collection: 'posts',
    data: { _status: 'published', relatedPosts: [post.id] } as never,
    id: linking.id,
    overrideAccess: true,
  })
  // A later draft holds the note in a version of its own.
  await payload.update({
    collection: 'posts',
    data: { title: `Noted post ${stamp}, again` },
    draft: true,
    id: post.id,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe.each([
  ['a visitor', () => null],
  ['a member who is not staff', () => member],
])('%s', (_, getUser) => {
  const as = () => ({ overrideAccess: false as const, user: getUser() })

  it.each(['pages', 'posts'] as const)(
    'is never given the note of %s, at any depth or as a draft',
    async (collection) => {
      for (const depth of [0, 1, 3]) {
        for (const draft of [false, true]) {
          const { docs } = await payload.find({
            collection,
            depth,
            draft,
            limit: 0,
            populate: { pages: { note: true }, posts: { note: true } } as never,
            ...as(),
          })
          expect(docs.length).toBeGreaterThan(0)
          expect(JSON.stringify(docs)).not.toContain(SECRET)
        }
      }
    },
  )

  it('is not given it by asking for that field', async () => {
    const doc = await payload.findByID({
      collection: 'posts',
      id: post.id,
      select: { note: true } as never,
      ...as(),
    })
    expect(doc).not.toHaveProperty('note')
  })

  it.each(['pages', 'posts'] as const)(
    'is not given the versions of %s',
    async (collection) => {
      await expect(
        payload.findVersions({ collection, ...as() }),
      ).rejects.toThrow(/not allowed/)
    },
  )

  it('cannot learn what a note holds by filtering or sorting', async () => {
    const find = (where: Where) =>
      payload.find({ collection: 'posts', where, ...as() })
    await expect(find({ note: { like: SECRET } })).rejects.toThrow(/note/)
    await expect(
      find({ 'relatedPosts.note': { like: SECRET } }),
    ).rejects.toThrow(/note/)
    await expect(
      payload.find({
        collection: 'pages',
        where: { 'parent.note': { like: SECRET } },
        ...as(),
      }),
    ).rejects.toThrow(/note/)
    await expect(
      payload.count({
        collection: 'posts',
        where: { note: { like: SECRET } },
        ...as(),
      }),
    ).rejects.toThrow(/note/)
    await expect(
      payload.find({ collection: 'posts', sort: 'note', ...as() }),
    ).rejects.toThrow(/note/)
  })
})

describe('whoever works on pages and posts', () => {
  it('reads the note and changes it', async () => {
    const as = { overrideAccess: false as const, user: editor }
    expect(
      await payload.findByID({ collection: 'pages', id: page.id, ...as }),
    ).toMatchObject({ note: expect.stringContaining(SECRET) })
    const changed = await payload.update({
      collection: 'posts',
      data: { note: `Settled: ${SECRET}.` },
      id: linking.id,
      ...as,
    })
    expect(changed.note).toBe(`Settled: ${SECRET}.`)
  })
})

describe('the note follows the rule of its collection', () => {
  const read = async (
    collection: 'pages' | 'posts',
    id: number | string,
    user: Person,
  ) => {
    const doc = await payload.findByID({
      collection,
      draft: true,
      id,
      overrideAccess: false,
      select: { note: true } as never,
      user,
    })
    return 'note' in doc
  }

  it('gives whoever keeps posts no page’s note, asked for, filtered or sorted by', async () => {
    const user = await createUser('note-posts', ['content:post-manager'])
    expect(await read('posts', post.id, user)).toBe(true)
    expect(await read('pages', page.id, user)).toBe(false)
    const as = { overrideAccess: false as const, user }
    await expect(
      payload.find({
        collection: 'pages',
        where: { note: { like: SECRET } },
        ...as,
      }),
    ).rejects.toThrow(/note/)
    await expect(
      payload.find({ collection: 'pages', sort: 'note', ...as }),
    ).rejects.toThrow(/note/)
    const { docs } = await payload.find({
      collection: 'posts',
      where: { note: { like: SECRET } },
      ...as,
    })
    expect(docs.length).toBeGreaterThan(0)
  })

  it('gives whoever keeps pages the note of a page and of no post', async () => {
    const user = await createUser('note-pages', ['content:page-manager'])
    expect(await read('pages', page.id, user)).toBe(true)
    expect(await read('posts', post.id, user)).toBe(false)
    const as = { overrideAccess: false as const, user }
    const { docs } = await payload.find({
      collection: 'pages',
      where: { note: { like: SECRET } },
      ...as,
    })
    expect(docs.length).toBeGreaterThan(0)
    await expect(
      payload.find({
        collection: 'posts',
        where: { note: { like: SECRET } },
        ...as,
      }),
    ).rejects.toThrow(/note/)
  })

  it('gives an author the notes of their own posts, to read and to change', async () => {
    const user = await createUser('note-author', ['content:author'])
    const listed = await createDocument('posts', {
      _status: 'draft',
      authors: [user.id],
      title: `Listed post ${stamp}`,
    })
    const as = { overrideAccess: false as const, user }
    const started = await payload.create({
      collection: 'posts',
      data: {
        _status: 'draft',
        content: text('The text.'),
        note: 'Mine.',
        title: `Started post ${stamp}`,
      } as never,
      draft: true,
      ...as,
    })
    expect(started).toMatchObject({ note: 'Mine.' })
    expect(await read('posts', listed.id, user)).toBe(true)
    expect(await read('posts', post.id, user)).toBe(false)
    expect(await read('pages', page.id, user)).toBe(false)
    expect(
      await payload.update({
        collection: 'posts',
        data: { note: 'Read it again.' },
        draft: true,
        id: listed.id,
        ...as,
      }),
    ).toMatchObject({ note: 'Read it again.' })

    // In a list, each post answers for itself.
    const { docs } = await payload.find({
      collection: 'posts',
      draft: true,
      limit: 0,
      ...as,
    })
    const noted = docs.filter((doc) => 'note' in doc).map(({ id }) => id)
    expect(noted).toHaveLength(2)
    expect(noted).toEqual(expect.arrayContaining([listed.id, started.id]))
    // A filter would tell of the posts of others.
    await expect(
      payload.find({
        collection: 'posts',
        where: { note: { like: SECRET } },
        ...as,
      }),
    ).rejects.toThrow(/note/)
  })
})

describe('what is made from a page or a post', () => {
  it('is one text for all languages, so a translation leaves it alone', () => {
    for (const slug of ['pages', 'posts'] as const) {
      const note = payload.collections[slug].config.flattenedFields.find(
        (field) => field.name === 'note',
      )
      expect(note).toMatchObject({ type: 'textarea' })
      expect(note).not.toHaveProperty('localized', true)
    }
  })

  it('holds no note in the search index', async () => {
    const { docs } = await payload.find({
      collection: 'search',
      depth: 0,
      limit: 0,
      overrideAccess: true,
      where: { title: { like: String(stamp) } },
    })
    expect(docs.length).toBeGreaterThan(0)
    expect(JSON.stringify(docs)).not.toContain(SECRET)
  })

  it('holds no note in the feed', async () => {
    const { feedResponse, resolveFeed } = createFeeds(async () => payload)
    const response = await feedResponse({
      description: 'Posts',
      feed: (await resolveFeed(['posts'], 'en'))!,
      locale: 'en',
      path: '/en/feeds/posts',
      title: 'Posts',
    })
    const feed = await response.text()
    expect(feed).toContain(String(stamp))
    expect(feed).not.toContain(SECRET)
  })
})
