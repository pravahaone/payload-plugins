import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * A document with no meta image shares its own lead picture: the image of a
 * page's hero or the poster of its video, a document's `heroImage`, or its
 * `cover`. The site's image is for a document with none.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

const stamp = Date.now()
let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']
let poster: { id: number | string }
let picture: { id: number | string }
let video: { id: number | string }

const generateMeta = createGenerateMeta(async () => payload)

const upload = (name: string, mimetype: string, data: Buffer) =>
  payload.create({
    collection: 'media',
    data: { alt: name } as never,
    file: { data, mimetype, name, size: data.length },
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({
    image: { id: 1, url: '/media/site.png' } as never,
    name: 'Example Organization',
  })
  const jpeg = await sharp({
    create: { background: '#3a6ea5', channels: 3, height: 300, width: 400 },
  })
    .jpeg()
    .toBuffer()
  poster = await upload(`poster-${stamp}.jpg`, 'image/jpeg', jpeg)
  picture = await upload(`picture-${stamp}.jpg`, 'image/jpeg', jpeg)
  video = await upload(
    `hero-${stamp}.mp4`,
    'video/mp4',
    await readFile(new URL('./clip.mp4', import.meta.url)),
  )
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  // The uploads are written to the dev folder, so they are taken away.
  for (const { id } of [poster, picture, video].filter(Boolean)) {
    await payload.delete({ collection: 'media', id, overrideAccess: true })
  }
  await payload.db.destroy?.()
})

/**
 * Returns the `og:image` of a new page, read as a page's view reads it;
 * with `later`, of the page once it is saved again with that data.
 */
const shareImageOf = async (
  title: string,
  data: Record<string, unknown>,
  later?: Record<string, unknown>,
) => {
  const page = await payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      layout: [{ blockType: 'content', columns: [] }],
      title: `${title} ${stamp}`,
      ...data,
    } as never,
    overrideAccess: true,
  })
  if (later) {
    await payload.update({
      collection: 'pages',
      id: page.id,
      data: later as never,
      overrideAccess: true,
    })
  }
  const meta = await generateMeta({
    collection: 'pages',
    doc: await payload.findByID({
      collection: 'pages',
      id: page.id,
      overrideAccess: true,
    }),
    locale: 'en',
  })
  const { images } = meta.openGraph as { images?: SharedImage[] }
  shared = images?.[0]
  return shared?.url
}

type SharedImage = {
  alt?: string
  height?: number
  url: string
  width?: number
}

/** The whole image entry of the page `shareImageOf` read last. */
let shared: SharedImage | undefined

describe('the share image of a page with a hero video', () => {
  it('is the video’s poster', async () => {
    const url = await shareImageOf('Video hero', {
      hero: { type: 'highImpact', media: video.id, posterImage: poster.id },
    })
    expect(url).toContain(`poster-${stamp}`)
  })

  it('says the poster’s own width, height and alt text', async () => {
    await shareImageOf('Video hero, measured', {
      hero: { type: 'highImpact', media: video.id, posterImage: poster.id },
    })
    expect(shared).toMatchObject({
      alt: `poster-${stamp}.jpg`,
      height: 300,
      width: 400,
    })
  })

  it('is the page’s own meta image where it has one', async () => {
    const url = await shareImageOf('Video hero with an image', {
      hero: { type: 'highImpact', media: video.id, posterImage: poster.id },
      meta: { image: picture.id },
    })
    expect(url).toContain(`picture-${stamp}`)
  })

  it('is the site’s image where the video has no poster', async () => {
    const url = await shareImageOf('Video hero without a poster', {
      hero: { type: 'highImpact', media: video.id },
    })
    expect(url).toContain('/media/site.png')
  })

  // A hero's video and poster are hidden, not emptied, when its type
  // changes, so the page still holds them.
  it.each(['lowImpact', 'none'])(
    'is the site’s image once the hero is %s, which shows no video',
    async (type) => {
      const url = await shareImageOf(
        `Video hero turned ${type}`,
        {
          hero: { type: 'highImpact', media: video.id, posterImage: poster.id },
        },
        { hero: { type } },
      )
      expect(url).toContain('/media/site.png')
    },
  )
})

describe('the share image of a page with a photograph in its hero', () => {
  it.each(['highImpact', 'mediumImpact'])(
    'is the photograph of a %s hero, with its measures and alt text',
    async (type) => {
      const url = await shareImageOf(`Photo hero ${type}`, {
        hero: { type, media: picture.id },
      })
      expect(url).toContain(`picture-${stamp}`)
      expect(shared).toMatchObject({
        alt: `picture-${stamp}.jpg`,
        height: 300,
        width: 400,
      })
    },
  )

  it('is the photograph, not a poster left from an earlier video', async () => {
    const url = await shareImageOf('Photo hero with a poster', {
      hero: { type: 'highImpact', media: picture.id, posterImage: poster.id },
    })
    expect(url).toContain(`picture-${stamp}`)
  })

  it('is the page’s own meta image where it has one', async () => {
    const url = await shareImageOf('Photo hero with an image', {
      hero: { type: 'highImpact', media: picture.id },
      meta: { image: poster.id },
    })
    expect(url).toContain(`poster-${stamp}`)
  })

  it.each(['lowImpact', 'none'])(
    'is the site’s image once the hero is %s, which shows no picture',
    async (type) => {
      const url = await shareImageOf(
        `Photo hero turned ${type}`,
        { hero: { type: 'highImpact', media: picture.id } },
        { hero: { type } },
      )
      expect(url).toContain('/media/site.png')
    },
  )
})

describe('the share image of a document with a picture of its own', () => {
  const imageOf = async (doc: Record<string, unknown>) => {
    const meta = await generateMeta({ doc, locale: 'en' })
    return (meta.openGraph as { images?: SharedImage[] }).images?.[0]?.url
  }
  const read = (id: number | string) =>
    payload.findByID({ collection: 'media', id, overrideAccess: true })

  it.each(['heroImage', 'cover'])('is its `%s`', async (field) => {
    expect(await imageOf({ [field]: await read(picture.id) })).toContain(
      `picture-${stamp}`,
    )
  })

  it('is its meta image where it has one', async () => {
    const doc = {
      heroImage: await read(picture.id),
      meta: { image: await read(poster.id) },
    }
    expect(await imageOf(doc)).toContain(`poster-${stamp}`)
  })

  it('is the site’s image where the picture is a video or was not read', async () => {
    expect(await imageOf({ heroImage: await read(video.id) })).toContain(
      '/media/site.png',
    )
    expect(await imageOf({ heroImage: picture.id })).toContain(
      '/media/site.png',
    )
    expect(await imageOf({ heroImage: null })).toContain('/media/site.png')
  })
})
