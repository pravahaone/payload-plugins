import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { CONTENT_PATHS } from '../../src'
import { createFeeds } from '../../src/server/feeds'

/**
 * On the content module's own config: a feed address resolves
 * to a listing query, a tag's feed takes the tags beneath it, a kind's
 * feed lives at its segment, and the rendering carries only what a visitor
 * may read.
 */

let payload: Payload
const stamp = Date.now().toString(36)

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

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the feeds', () => {
  it('live under a path the module occupies', () => {
    expect(CONTENT_PATHS).toContain('/feeds')
  })

  it('resolve every post, a kind, a tag with the tags beneath it, and nothing for the rest', async () => {
    const { resolveFeed } = createFeeds(async () => payload)
    const parent = await payload.create({
      collection: 'tags',
      data: { slug: `fed-${stamp}`, title: `Fed ${stamp}` },
      overrideAccess: true,
    })
    const child = await payload.create({
      collection: 'tags',
      data: {
        parent: parent.id,
        slug: `fed-child-${stamp}`,
        title: `Fed child ${stamp}`,
      },
      overrideAccess: true,
    })
    expect(await resolveFeed(['posts'], 'en')).toMatchObject({
      key: 'posts',
      query: { collection: 'posts', sort: 'newest' },
    })
    expect(await resolveFeed(['reports'], 'en')).toMatchObject({
      key: 'kind',
      query: { filters: { posts: { kind: ['report'] } } },
      subject: 'postKinds.report.title',
    })
    const tag = await resolveFeed(['tags', `fed-${stamp}`], 'en')
    expect(tag?.key).toBe('tag')
    expect(tag?.subject).toBe(`Fed ${stamp}`)
    const ids = (tag?.query.filters as { posts: { tags: string[] } }).posts.tags
    expect(ids.sort()).toEqual([parent.id, child.id].sort())
    expect(await resolveFeed(['tags', 'nobody'], 'en')).toBeNull()
    expect(await resolveFeed(['users'], 'en')).toBeNull()
    expect(await resolveFeed(['posts', 'extra'], 'en')).toBeNull()
    // No location module on this config: no feed by location.
    expect(await resolveFeed(['locations', 'x'], 'en')).toBeNull()
  })

  it('render the published posts of a tag, newest first, with the summary and never a draft', async () => {
    const { feedResponse, resolveFeed } = createFeeds(async () => payload)
    const tag = await payload.create({
      collection: 'tags',
      data: { slug: `feed-tag-${stamp}`, title: `Feed tag ${stamp}` },
      overrideAccess: true,
    })
    await post('Older fed', {
      meta: { description: 'The older one.' },
      publishedAt: '2026-01-01T00:00:00.000Z',
      tags: [tag.id],
    })
    await post('Newer fed', {
      publishedAt: '2026-02-01T00:00:00.000Z',
      tags: [tag.id],
    })
    await post('Draft fed', { _status: 'draft', tags: [tag.id] })
    const feed = (await resolveFeed(['tags', `feed-tag-${stamp}`], 'en'))!
    const response = await feedResponse({
      description: 'What we publish.',
      feed,
      locale: 'en',
      path: `/en/feeds/tags/feed-tag-${stamp}`,
      title: 'Posts on the tag',
    })
    expect(response.headers.get('content-type')).toContain(
      'application/rss+xml',
    )
    const xml = await response.text()
    const newer = xml.indexOf(`Newer fed ${stamp}`)
    const older = xml.indexOf(`Older fed ${stamp}`)
    expect(newer).toBeGreaterThan(-1)
    expect(older).toBeGreaterThan(newer)
    expect(xml).toContain(`/en/articles/older-fed-${stamp}</link>`)
    expect(xml).toContain(
      '<description><![CDATA[The older one.]]></description>',
    )
    expect(xml).not.toContain('Draft fed')
  })
})
