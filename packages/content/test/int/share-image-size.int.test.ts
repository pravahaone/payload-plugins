import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * A shared picture comes with its size and its alt text, the editor's
 * picture and the site's alike.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

const stamp = Date.now()
let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']
let picture: { id: number | string }

const generateMeta = createGenerateMeta(async () => payload)

beforeAll(async () => {
  payload = await getPayload({ config })
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({
    image: {
      alt: 'The entrance',
      height: 400,
      id: 1,
      url: '/media/site.png',
      width: 800,
    } as never,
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
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  // The upload is written to the dev folder, so it is taken away.
  if (picture) {
    await payload.delete({
      collection: 'media',
      id: picture.id,
      overrideAccess: true,
    })
  }
  await payload.db.destroy?.()
})

const createPage = async (
  title: string,
  data: Record<string, unknown> = {},
) => {
  const page = await payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      title,
      ...data,
    } as never,
    overrideAccess: true,
  })
  return payload.findByID({
    collection: 'pages',
    depth: 1,
    id: page.id,
    overrideAccess: true,
  })
}

type Shared = {
  images?: { alt?: string; height?: number; url: string; width?: number }[]
}

describe('the shared picture’s size and alt text', () => {
  it('are the editor’s picture’s own', async () => {
    const doc = await createPage(`Sized ${stamp}`, {
      meta: { image: picture.id },
    })
    const meta = await generateMeta({ collection: 'pages', doc, locale: 'en' })
    expect((meta.openGraph as Shared).images?.[0]).toMatchObject({
      alt: `The hall at dusk ${stamp}`,
      height: 600,
      width: 900,
    })
  })

  it('are the `og` size’s where the app’s media has one', async () => {
    // The dev config's media has no `og` size, so the upload is written out
    // as a document read from an app whose media has one.
    const meta = await generateMeta({
      collection: 'pages',
      doc: {
        meta: {
          image: {
            alt: 'The hall at dusk',
            height: 2000,
            url: '/api/media/file/hall.jpg',
            variants: {
              og: {
                height: 630,
                url: '/api/media/file/hall-1200x630.jpg',
                width: 1200,
              },
            },
            width: 3000,
          },
        },
        slug: 'hall',
        title: 'The hall',
      } as never,
      locale: 'en',
    })
    expect((meta.openGraph as Shared).images?.[0]).toMatchObject({
      alt: 'The hall at dusk',
      height: 630,
      width: 1200,
    })
    expect((meta.openGraph as Shared).images?.[0]?.url).toContain(
      'hall-1200x630.jpg',
    )
  })

  it('are the site’s image’s own for a page without a picture', async () => {
    const doc = await createPage(`No picture ${stamp}`)
    const meta = await generateMeta({ collection: 'pages', doc, locale: 'en' })
    expect((meta.openGraph as Shared).images?.[0]).toEqual({
      alt: 'The entrance',
      height: 400,
      url: expect.stringContaining('/media/site.png'),
      width: 800,
    })
  })
})
