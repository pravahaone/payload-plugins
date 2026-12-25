import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getContentOptions } from '../../src/options'
import { createGenerateMeta } from '../../src/server/generate-meta'

/**
 * The language a shared page says it is in, and the other languages it
 * names: Open Graph's `language_TERRITORY`, with the app's country where
 * the locale names none, and each other locale a visitor can read the
 * document in. This package's dev config does not install the
 * translate plugin, so its fields are put on the document as the plugin
 * would leave them.
 */

vi.mock('next/cache', () => ({ unstable_cache: (read: unknown) => read }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

let payload: Payload
let identity: ReturnType<typeof getContentOptions>['site']['identity']
let page: Record<string, unknown>
const generateMeta = createGenerateMeta(async () => payload)

const shared = async (locale: string, fields: Record<string, unknown> = {}) => {
  const meta = await generateMeta({
    collection: 'pages',
    doc: { ...page, ...fields } as never,
    locale,
  })
  const { alternateLocale, locale: own } = meta.openGraph as {
    alternateLocale?: string[]
    locale?: string
  }
  return { alternateLocale, locale: own }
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
      slug: `shared-locale-${Date.now().toString(36)}`,
      title: 'Shared locale',
    } as never,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
})

afterAll(async () => {
  getContentOptions(payload).site.identity = identity
  await payload.db.destroy?.()
})

/** Runs `read` as an app in `country` would, then puts the config back. */
const inCountry = async <T>(country: string, read: () => Promise<T>) => {
  const { admin } = payload.config
  const custom = admin.custom
  admin.custom = { ...custom, country }
  try {
    return await read()
  } finally {
    admin.custom = custom
  }
}

describe('the language of a shared page', () => {
  it('names no language the document is not published in', async () => {
    // Published in English alone: a visitor cannot read it in Spanish.
    expect(await shared('en')).toEqual({ alternateLocale: [], locale: 'en' })
  })

  it('names each other language the document is published in', async () => {
    await payload.update({
      id: page.id as number,
      collection: 'pages',
      data: { _status: 'published', title: 'Idioma compartido' } as never,
      locale: 'es',
      overrideAccess: true,
    })
    expect(await shared('en')).toEqual({
      alternateLocale: ['es'],
      locale: 'en',
    })
    expect(await shared('es')).toEqual({
      alternateLocale: ['en'],
      locale: 'es',
    })
  })

  it('is written with the app’s country where the locale names none', async () => {
    expect(await inCountry('US', () => shared('en'))).toEqual({
      alternateLocale: ['es_US'],
      locale: 'en_US',
    })
    expect(await inCountry('GB', () => shared('es'))).toEqual({
      alternateLocale: ['en_GB'],
      locale: 'es_GB',
    })
  })

  it('names none for a document of a collection Payload does not have', async () => {
    const meta = await generateMeta({
      collection: 'no-such-collection',
      doc: page as never,
      locale: 'en',
    })
    expect(meta.openGraph).toMatchObject({ alternateLocale: [], locale: 'en' })
  })

  it('names no language the translate plugin says was never written', async () => {
    // Tracked by the translate plugin, and written in its source locale
    // alone: the Spanish read has no date of its own.
    expect(
      await shared('en', { sourceUpdatedAt: new Date().toISOString() }),
    ).toEqual({ alternateLocale: [], locale: 'en' })
  })

  it('is the language of the page’s words, in a locale the document was never written in', async () => {
    expect(
      await shared('es', { sourceUpdatedAt: new Date().toISOString() }),
    ).toEqual({ alternateLocale: [], locale: 'en' })
  })
})
