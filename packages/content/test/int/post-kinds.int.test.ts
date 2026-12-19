import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { CONTENT_PATHS } from '../../src'
import { getListingItems } from '../../src/server/listing'

/**
 * On the content module's own config: a post has a kind, its
 * address is stored from the kind's segment and its slug, a change of
 * either leaves a redirect behind, and the kinds' segments are
 * the module's.
 */

let payload: Payload
const stamp = Date.now().toString(36)

/** The least a post body can be. */
const body = (text: string) => ({
  root: {
    children: [
      {
        children: [{ format: 0, text, type: 'text', version: 1 }],
        direction: null,
        format: '',
        indent: 0,
        type: 'paragraph',
        version: 1,
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

const post = (title: string, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'posts',
    data: {
      _status: 'published',
      content: body(title),
      slug: `${title}-${stamp}`.toLowerCase().replace(/\s+/g, '-'),
      title: `${title} ${stamp}`,
      ...data,
    } as never,
    overrideAccess: true,
  })

const rulesFrom = async (from: string) =>
  (
    await payload.find({
      collection: 'redirects',
      pagination: false,
      where: { from: { equals: from } },
      overrideAccess: true,
    })
  ).docs

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a post’s kind', () => {
  it('is an article unless said, and sets the stored address', async () => {
    const article = await post('Plain')
    expect(article.kind).toBe('article')
    expect(article.path).toBe(`articles/plain-${stamp}`)
    const report = await post('Told', { kind: 'report' })
    expect(report.path).toBe(`reports/told-${stamp}`)
  })

  it('is refused when nobody offers it', async () => {
    await expect(post('Odd', { kind: 'bulletin' })).rejects.toMatchObject({
      status: 400,
    })
  })

  it('leaves a redirect from the old address when it changes, and when the slug does', async () => {
    const moved = await post('Moving')
    await payload.update({
      collection: 'posts',
      id: moved.id,
      data: { kind: 'announcement' } as never,
      overrideAccess: true,
    })
    const [byKind] = await rulesFrom(`/articles/moving-${stamp}`)
    expect(byKind?.to).toMatchObject({
      reference: { relationTo: 'posts' },
      type: 'reference',
    })
    await payload.update({
      collection: 'posts',
      id: moved.id,
      data: { slug: `moved-${stamp}` } as never,
      overrideAccess: true,
    })
    const [bySlug] = await rulesFrom(`/announcements/moving-${stamp}`)
    expect(bySlug?.to?.type).toBe('reference')
    const now = await payload.findByID({
      collection: 'posts',
      id: moved.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(now.path).toBe(`announcements/moved-${stamp}`)
  })

  it('occupies each kind’s segment, beside the index of every post', () => {
    expect(CONTENT_PATHS).toEqual(
      expect.arrayContaining([
        '/posts',
        '/articles',
        '/announcements',
        '/reports',
      ]),
    )
  })

  it('is what a listing links a post by', async () => {
    const listed = await post('Listed', { kind: 'report' })
    const items = await getListingItems(
      payload,
      {
        collection: 'posts',
        populateBy: 'collection',
        sort: 'newest',
        limit: 50,
      },
      { locale: 'en' },
    )
    expect(items.find((item) => item.id === listed.id)?.href).toBe(
      `/en/reports/listed-${stamp}`,
    )
  })
})
