import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildEditorState } from '@payloadcms/richtext-lexical'
import { getPayload, type Payload } from 'payload'
import { slugify } from 'payload/shared'

import config from '../../dev/payload.config'
import { createFeeds } from '../../src/server/feeds'
import { createSitemap } from '../../src/server/sitemap'

let payload: Payload
const stamp = Date.now().toString(36)

const createPost = (data: object) =>
  payload.create({
    collection: 'posts',
    data: {
      _status: 'published',
      content: buildEditorState({ text: 'The text.' }),
      ...data,
    } as never,
    locale: 'en',
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a slug made from a title in any script', () => {
  it('keeps the letters, and stays when the post is saved again', async () => {
    for (const [title, slug] of [
      [`আমাদের কথা ${stamp}`, `আমাদের-কথা-${stamp}`],
      [`من نحن ${stamp}`, `من-نحن-${stamp}`],
      [`Über uns ${stamp}`, `über-uns-${stamp}`],
      [`About us ${stamp}`, `about-us-${stamp}`],
    ] as const) {
      const post = await createPost({ title })
      expect(post.slug).toBe(slug)
      const again = await payload.update({
        collection: 'posts',
        data: { slug: post.slug, title: `${title} 2` } as never,
        id: post.id,
        overrideAccess: true,
      })
      expect(again.slug).toBe(slug)
    }
  })

  it('is as before in another language, and stays when that one is saved', async () => {
    const title = `আমাদের কথা ${stamp}x`
    const foreign = await payload.create({
      collection: 'posts',
      data: { content: buildEditorState({ text: 'x' }), title } as never,
      draft: true,
      locale: 'es',
      overrideAccess: true,
    })
    expect(foreign.slug).toBe(slugify(title))

    const post = await createPost({ title: `আমাদের লেখা ${stamp}` })
    const again = await payload.update({
      collection: 'posts',
      data: {
        content: buildEditorState({ text: 'El texto.' }),
        slug: post.slug,
        title: 'Nuestro texto',
      } as never,
      id: post.id,
      locale: 'es',
      overrideAccess: true,
    })
    expect(again.slug).toBe(post.slug)
  })

  it('leaves a slug stored before as it is', async () => {
    const post = await createPost({
      slug: `ber-uns-${stamp}`,
      title: `Über uns ${stamp}`,
    })
    const again = await payload.update({
      collection: 'posts',
      data: { title: `Über uns heute ${stamp}` } as never,
      id: post.id,
      overrideAccess: true,
    })
    expect(again.slug).toBe(`ber-uns-${stamp}`)
  })

  it('is percent-encoded in the sitemap and the feed', async () => {
    const draft = await createPost({
      _status: 'draft',
      title: `আমাদের খবর ${stamp}`,
    })
    const post = await payload.update({
      collection: 'posts',
      data: { _status: 'published' },
      id: draft.id,
      overrideAccess: true,
    })
    expect(post.path).toMatch(new RegExp(`/আমাদের-খবর-${stamp}$`))
    const address = `/en/${post.path!.split('/').map(encodeURIComponent).join('/')}`

    const entries = await createSitemap(async () => payload)()
    expect(entries.some(({ url }) => url.endsWith(address))).toBe(true)
    expect(entries.every(({ url }) => /^[\x21-\x7e]+$/.test(url))).toBe(true)

    const { feedResponse, resolveFeed } = createFeeds(async () => payload)
    const response = await feedResponse({
      description: 'Posts',
      feed: (await resolveFeed(['posts'], 'en'))!,
      locale: 'en',
      path: '/en/feeds/posts',
      title: 'Posts',
    })
    expect(await response.text()).toContain(address)
  })
})
