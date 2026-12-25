import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * The kind of thing a shared link says it is: a post is an article, with its
 * dates, and a page is a website.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

const stamp = Date.now()
let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']

const generateMeta = createGenerateMeta(async () => payload)

beforeAll(async () => {
  payload = await getPayload({ config })
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({ name: 'Example Organization' })
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  await payload.db.destroy?.()
})

const read = <T>(collection: 'pages' | 'posts', id: number | string) =>
  payload.findByID({ collection, depth: 1, id, overrideAccess: true }) as T

type Shared = { modifiedTime?: string; publishedTime?: string; type?: string }

describe('the kind of thing shared', () => {
  it('is an article for a post, with its dates', async () => {
    const post = await payload.create({
      collection: 'posts',
      data: {
        _status: 'published',
        content: {
          root: {
            children: [
              {
                children: [
                  { text: 'A day at the hall.', type: 'text', version: 1 },
                ],
                type: 'paragraph',
                version: 1,
              },
            ],
            type: 'root',
            version: 1,
          },
        },
        publishedAt: '2026-11-02T10:00:00.000Z',
        slug: `shared-post-${stamp}`,
        title: `Shared post ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const doc = await read<{ updatedAt: string }>('posts', post.id)
    const meta = await generateMeta({
      collection: 'posts',
      doc: doc as never,
      locale: 'en',
    })
    expect(meta.openGraph as Shared).toMatchObject({
      modifiedTime: doc.updatedAt,
      publishedTime: '2026-11-02T10:00:00.000Z',
      type: 'article',
    })
  })

  it('is a website for a page, though a page holds a publish date too', async () => {
    const page = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        publishedAt: '2026-11-02T10:00:00.000Z',
        title: `Dated page ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const meta = await generateMeta({
      collection: 'pages',
      doc: await read('pages', page.id),
      locale: 'en',
    })
    expect((meta.openGraph as Shared).type).toBe('website')
  })
})
