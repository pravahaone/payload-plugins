import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * A page's title in the browser and on a shared card: its SEO title, else
 * the document's own title, then the site's name. A page written through
 * the Local API has no SEO title; one the editor generated holds the
 * document's title alone, and the site's name is added once.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

const SITE = 'Example Organization'
let payload: Payload
let editor: unknown
let identity: ReturnType<typeof getContentOptions>['site']['identity']

beforeAll(async () => {
  payload = await getPayload({ config })
  // The site's name, as a site that mounts the platform gives it.
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({ name: SITE })
  editor = await payload.create({
    collection: 'users',
    data: {
      email: `title-editor-${Date.now().toString(36)}@example.test`,
      grants: [{ note: 'test', role: 'content:administrator' }],
      name: 'Editor',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  await payload.db.destroy?.()
})

const stamp = Date.now()
const generateMeta = createGenerateMeta(async () => payload)

const createPage = (title: string, meta?: { title: string }) =>
  payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      title,
      ...(meta ? { meta } : {}),
    } as never,
    overrideAccess: true,
  })

describe('a page’s title', () => {
  it('is the document’s own title and the site’s name when it has no SEO title', async () => {
    const page = await createPage(`About us ${stamp}`)
    const meta = await generateMeta({
      collection: 'pages',
      doc: page as never,
      locale: 'en',
    })
    expect(meta.title).toBe(`About us ${stamp} | ${SITE}`)
    expect((meta.openGraph as { title?: string }).title).toBe(
      `About us ${stamp} | ${SITE}`,
    )
  })

  it('is the site’s name alone where the collection names no title field', async () => {
    // Payload's own default for `admin.useAsTitle` is the id.
    const untitled = payload.config.collections.find(
      (each) => each.admin?.useAsTitle === 'id',
    )!
    const meta = await generateMeta({
      collection: untitled.slug,
      doc: { id: 'a1b2c3' } as never,
      locale: 'en',
    })
    expect(meta.title).toBe(SITE)
  })

  it('is the site’s name alone where the page’s title is the site’s name', async () => {
    const page = await createPage(SITE)
    const meta = await generateMeta({
      collection: 'pages',
      doc: page as never,
      locale: 'en',
    })
    expect(meta.title).toBe(SITE)
  })

  it('names the site once when the editor generated the SEO title', async () => {
    const endpoint = payload.config.endpoints.find(
      (each) => each.path === '/plugin-seo/generate-title',
    )!
    const req = await createPayloadRequest({ payload, user: editor as never })
    req.json = async () => ({
      collectionSlug: 'pages',
      doc: { title: `Visiting hours ${stamp}` },
      locale: 'en',
    })
    const { result } = (await (await endpoint.handler(req)).json()) as {
      result: string
    }
    const page = await createPage(`Visiting hours ${stamp}`, { title: result })
    const meta = await generateMeta({
      collection: 'pages',
      doc: page as never,
      locale: 'en',
    })
    expect(meta.title).toBe(`Visiting hours ${stamp} | ${SITE}`)
  })
})
