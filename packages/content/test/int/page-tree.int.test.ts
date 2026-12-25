import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * Against a real database: a page's parent is a
 * page, its address is stored, a slug is unique among siblings, a reserved
 * path stays reserved at any depth, and a move carries the subtree.
 */

let payload: Payload

const block = { blockType: 'content', columns: [] }

const page = (
  data: Record<string, unknown>,
  options: { draft?: boolean } = {},
) =>
  payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: { type: 'none' },
      layout: [block],
      ...data,
    } as never,
    draft: options.draft ?? false,
    overrideAccess: true,
  })

const read = (id: number | string, draft = false) =>
  payload.findByID({
    collection: 'pages',
    id,
    depth: 0,
    draft,
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('pages are a tree with a stored path', () => {
  it('stores an address from the parent chain, and lets two pages share a slug under different parents', async () => {
    const north = await page({ title: 'North Center' })
    const south = await page({ title: 'South Center' })
    expect(north.path).toBe('north-center')

    const northHistory = await page({ parent: north.id, title: 'History' })
    const southHistory = await page({ parent: south.id, title: 'History' })
    expect(northHistory.slug).toBe('history')
    expect(southHistory.slug).toBe('history')
    expect(northHistory.path).toBe('north-center/history')
    expect(southHistory.path).toBe('south-center/history')

    const found = await payload.find({
      collection: 'pages',
      where: { path: { equals: 'south-center/history' } },
      overrideAccess: true,
    })
    expect(found.docs.map((doc) => doc.id)).toEqual([southHistory.id])
  })

  it('refuses a second page with the same slug under the same parent, naming the slug', async () => {
    const hub = await page({ title: 'Teachers' })
    await page({ parent: hub.id, title: 'Founder' })
    await expect(
      page({ parent: hub.id, title: 'Founder' }),
    ).rejects.toMatchObject({
      data: { errors: [{ path: 'slug' }] },
    })
  })

  it('keeps a reserved path reserved at any depth', async () => {
    // `/posts` is the content module's own; nobody builds `/posts/archive`
    // out of two pages, and a page may not be `/posts` either.
    await expect(page({ slug: 'posts', title: 'Posts' })).rejects.toMatchObject(
      { data: { errors: [{ path: 'slug' }] } },
    )
    const search = await page({ slug: 'find', title: 'Find' })
    await expect(
      payload.update({
        collection: 'pages',
        id: search.id,
        data: { slug: 'search' } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({ data: { errors: [{ path: 'slug' }] } })
  })

  it('leaves the biographies’ path to a page, and what is beneath it to theirs', async () => {
    const mark = Date.now().toString(36)
    const people = await page({ slug: 'people', title: 'People' })
    await expect(
      page({ parent: people.id, slug: `ana-${mark}`, title: 'Ana' }),
    ).rejects.toMatchObject({ data: { errors: [{ path: 'slug' }] } })
  })

  it('lets nothing hang beneath the home page, which is the root', async () => {
    const home = await page({ slug: 'home', title: 'Home' })
    expect(home.path).toBe('home')
    await expect(
      page({ parent: home.id, title: 'Beneath home' }),
    ).rejects.toMatchObject({ data: { errors: [{ path: 'parent' }] } })
  })

  it('carries the subtree when a page is renamed or moved', async () => {
    const a = await page({ title: 'Alpha' })
    const b = await page({ parent: a.id, title: 'Beta' })
    const c = await page({ parent: b.id, title: 'Gamma' })
    expect(c.path).toBe('alpha/beta/gamma')

    await payload.update({
      collection: 'pages',
      id: a.id,
      data: { slug: 'first' } as never,
      overrideAccess: true,
    })
    expect((await read(b.id)).path).toBe('first/beta')
    expect((await read(c.id)).path).toBe('first/beta/gamma')

    const elsewhere = await page({ title: 'Elsewhere' })
    await payload.update({
      collection: 'pages',
      id: b.id,
      data: { parent: elsewhere.id } as never,
      overrideAccess: true,
    })
    expect((await read(b.id)).path).toBe('elsewhere/beta')
    expect((await read(c.id)).path).toBe('elsewhere/beta/gamma')
  })

  it('leaves the live subtree where it is while a rename is only a draft, and carries it on publish', async () => {
    const about = await page({ slug: 'about-draft-rename', title: 'About' })
    const team = await page({ parent: about.id, title: 'Team' })
    await payload.update({
      collection: 'pages',
      id: about.id,
      data: { slug: 'who-we-are-draft' } as never,
      draft: true,
      overrideAccess: true,
    })
    expect((await read(team.id)).path).toBe('about-draft-rename/team')

    await payload.update({
      collection: 'pages',
      id: about.id,
      data: { _status: 'published' } as never,
      overrideAccess: true,
    })
    expect((await read(about.id)).path).toBe('who-we-are-draft')
    expect((await read(team.id)).path).toBe('who-we-are-draft/team')
  })

  it('dates a page when it is first published, by any API, and not before', async () => {
    const drafted = await page({ _status: 'draft', title: 'Dated later' })
    expect(drafted.publishedAt ?? null).toBeNull()
    const published = await payload.update({
      collection: 'pages',
      id: drafted.id,
      data: { _status: 'published' } as never,
      overrideAccess: true,
    })
    expect(published.publishedAt).toBeTruthy()
  })

  it('does not delete a page that has pages beneath it', async () => {
    const hub = await page({ title: 'Hub to keep' })
    const leaf = await page({ parent: hub.id, title: 'Leaf' })
    await expect(
      payload.delete({ collection: 'pages', id: hub.id, overrideAccess: true }),
    ).rejects.toMatchObject({ status: 409 })
    await payload.delete({
      collection: 'pages',
      id: leaf.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'pages',
      id: hub.id,
      overrideAccess: true,
    })
  })

  it('leaves a child’s unpublished changes unpublished and unburied when its parent moves', async () => {
    const parent = await page({ title: 'Parent' })
    const child = await page({ parent: parent.id, title: 'Child as published' })
    // An editor's pending change to the child, not yet published.
    await payload.update({
      collection: 'pages',
      id: child.id,
      data: { title: 'Child with a pending change' } as never,
      draft: true,
      overrideAccess: true,
    })

    await payload.update({
      collection: 'pages',
      id: parent.id,
      data: { slug: 'moved' } as never,
      overrideAccess: true,
    })

    const live = await read(child.id)
    expect(live.path).toBe('moved/child-as-published')
    expect(live.title).toBe('Child as published')
    expect(live._status).toBe('published')
    const pending = await read(child.id, true)
    expect(pending.title).toBe('Child with a pending change')
    expect(pending.path).toBe('moved/child-as-published')
  })
})
