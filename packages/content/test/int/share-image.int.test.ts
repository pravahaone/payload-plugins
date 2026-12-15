import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions, type SiteIdentity } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * The image a shared page shows: the document's own, else the site's from
 * `site.identity`, else none.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']
let siteImage: SiteIdentity['image']

beforeAll(async () => {
  payload = await getPayload({ config })
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({ image: siteImage, name: 'Example' })
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  await payload.db.destroy?.()
})

const generateMeta = createGenerateMeta(async () => payload)
const upload = (url: string) => ({ id: 1, url }) as never

const getImages = async (image?: unknown) => {
  const meta = await generateMeta({
    collection: 'pages',
    doc: { meta: { image }, slug: 'about' } as never,
    locale: 'en',
  })
  return (meta.openGraph as { images?: unknown }).images
}

describe('a page’s share image', () => {
  it('is the document’s own image', async () => {
    siteImage = upload('/media/site.png')
    expect(await getImages(upload('/media/own.png'))).toEqual([
      { url: 'http://localhost:3000/media/own.png' },
    ])
  })

  it('is the site’s image for a document without one', async () => {
    siteImage = upload('/media/site.png')
    expect(await getImages()).toEqual([
      { url: 'http://localhost:3000/media/site.png' },
    ])
  })

  it('is none where the site has none either', async () => {
    siteImage = undefined
    expect(await getImages()).toBeUndefined()
  })
})
