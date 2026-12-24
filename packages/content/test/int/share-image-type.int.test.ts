import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * A document's share picture is a picture, never a video: the field offers
 * pictures only, Payload refuses to publish another kind, and a video stored
 * there before is not shared.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

const stamp = Date.now()
let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']
let picture: { id: number | string }
let video: { id: number | string }

const generateMeta = createGenerateMeta(async () => payload)

beforeAll(async () => {
  payload = await getPayload({ config })
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({
    image: { id: 1, url: '/media/site.png' } as never,
    name: 'Example Organization',
  })
  const bytes = await sharp({
    create: { background: '#3a6ea5', channels: 3, height: 600, width: 900 },
  })
    .jpeg()
    .toBuffer()
  picture = await payload.create({
    collection: 'media',
    data: { alt: `The hall at dusk ${stamp}` } as never,
    file: {
      data: bytes,
      mimetype: 'image/jpeg',
      name: `hall-${stamp}.jpg`,
      size: bytes.length,
    },
    overrideAccess: true,
  })
  // A short video, as an editor could upload one to the library.
  const clip = await readFile(new URL('./clip.mp4', import.meta.url))
  video = await payload.create({
    collection: 'media',
    data: { alt: `A clip ${stamp}` } as never,
    file: {
      data: clip,
      mimetype: 'video/mp4',
      name: `clip-${stamp}.mp4`,
      size: clip.length,
    },
    overrideAccess: true,
  })
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  // The uploads are written to the dev folder, so they are taken away.
  for (const { id } of [picture, video].filter(Boolean)) {
    await payload.delete({ collection: 'media', id, overrideAccess: true })
  }
  await payload.db.destroy?.()
})

const createPage = (
  title: string,
  data: Record<string, unknown> = {},
  draft = false,
) =>
  payload.create({
    collection: 'pages',
    data: {
      _status: draft ? 'draft' : 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      title,
      ...data,
    } as never,
    draft,
    overrideAccess: true,
  })

describe('the share picture', () => {
  // Payload checks a field's choices when a document is published, not
  // when a draft is saved, so a draft keeps what it holds.
  const draftWithClip = (title: string) =>
    createPage(`${title} ${stamp}`, { meta: { image: video.id } }, true)

  it('is not a picture: the draft saves, and publishing it is refused', async () => {
    const page = await draftWithClip('Clip to publish')
    const refused = await payload
      .update({
        collection: 'pages',
        data: { _status: 'published' } as never,
        id: page.id,
        overrideAccess: true,
      })
      .catch((error: { data?: { errors?: { path?: string }[] } }) => error)
    expect(
      (
        refused as { data?: { errors?: { path?: string }[] } }
      ).data?.errors?.map(({ path }) => path),
    ).toEqual(['meta.image'])
  })

  it('is published when it is a picture', async () => {
    const page = await createPage(`Picture page ${stamp}`, {
      meta: { image: picture.id },
    })
    expect(page._status).toBe('published')
  })

  it('is not shared when a stored one is not a picture', async () => {
    const page = await draftWithClip('Clip kept')
    const meta = await generateMeta({
      collection: 'pages',
      doc: await payload.findByID({
        collection: 'pages',
        depth: 1,
        draft: true,
        id: page.id,
        overrideAccess: true,
      }),
      locale: 'en',
    })
    const { images } = meta.openGraph as { images?: { url: string }[] }
    expect(images?.[0]?.url).toContain('/media/site.png')
  })
})
