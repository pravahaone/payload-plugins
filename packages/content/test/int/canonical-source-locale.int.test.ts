import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * A page's canonical URL where the translate plugin keeps its fields on the
 * document: a locale the page is written in is its own canonical page, and
 * a locale never written names the page of the document's source locale.
 * This package's dev config does not install that plugin, so the fields
 * are put on the document as the plugin would leave them.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']
let page: Record<string, unknown>
const slug = `canonical-source-${Date.now().toString(36)}`
const generateMeta = createGenerateMeta(async () => payload)

/** The canonical URL of the page in `locale`, with the plugin's `fields`. */
const canonical = async (locale: string, fields: Record<string, unknown>) => {
  const meta = await generateMeta({
    collection: 'pages',
    doc: { ...page, ...fields } as never,
    locale,
  })
  return String(meta.alternates?.canonical)
}

beforeAll(async () => {
  payload = await getPayload({ config })
  const site = getContentOptions(payload).site
  identity = site.identity
  site.identity = async () => ({ name: 'Example Organization' })
  page = (await payload.create({
    collection: 'pages',
    data: {
      _status: 'published',
      hero: { type: 'none' },
      layout: [{ blockType: 'content', columns: [] }],
      slug,
      title: 'Canonical source',
    } as never,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  await payload.db.destroy?.()
})

describe('a page’s canonical URL, with the translate plugin’s fields', () => {
  const written = new Date().toISOString()

  it('is the default locale’s page in a locale never written, where the document names no source', async () => {
    expect(await canonical('es', { sourceUpdatedAt: written })).toMatch(
      new RegExp(`/en/${slug}$`),
    )
  })

  it('is the source locale’s page in a locale never written, the default one too', async () => {
    const fields = { sourceLocale: 'es', sourceUpdatedAt: written }
    expect(await canonical('en', fields)).toMatch(new RegExp(`/es/${slug}$`))
    expect(await canonical('es', fields)).toMatch(new RegExp(`/es/${slug}$`))
  })

  it('is the page itself in a locale it is written in', async () => {
    const fields = {
      localeUpdatedAt: written,
      sourceLocale: 'es',
      sourceUpdatedAt: written,
    }
    expect(await canonical('en', fields)).toMatch(new RegExp(`/en/${slug}$`))
  })
})
