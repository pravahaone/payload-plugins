import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, type Payload } from 'payload'

import {
  content,
  buildLegalBodyFromTemplate,
  type ContentAccess,
} from '../../src'
import { getListableRegistrations } from '../../src/blocks/listing/registry'
import { getGlobalAsVisitor } from '../../src/globals/get-global-as-visitor'
import { getAlbum, getAlbums } from '../../src/server/albums'
import { createLegalDocuments } from '../../src/server/legal-documents'
import { getCollectionListingItems } from '../../src/server/listing'
import { getStoredSaying } from '../../src/server/saying'

// Outside a Next request there is no cache to keep the documents in.
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  unstable_cache: <T>(read: T) => read,
}))

/**
 * The site's reads follow the app's own fallback rules: a language whose
 * `fallbackLocale` is another language shows that language's words where
 * its own are missing, not the default language's. A config of its own,
 * under its own Postgres schema, since the dev config has no such language.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** A language that falls back to Spanish, not to English. */
const MEXICAN = 'es-MX'

const nobody = () => false
const access: ContentAccess = {
  manageAlbums: nobody,
  manageHeaderAndFooter: nobody,
  manageForms: nobody,
  updateLegalDocuments: nobody,
  managePages: nobody,
  managePosts: nobody,
  manageRedirects: nobody,
  manageTags: nobody,
  addPhotos: nobody,
  publishContent: nobody,
  manageLegalDocuments: nobody,
  authorPosts: nobody,
  reindexSearch: nobody,
}

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'users',
          auth: true,
          fields: [{ name: 'name', type: 'text' }],
        },
        {
          slug: 'media',
          access: { read: () => true },
          fields: [{ name: 'alt', type: 'text', localized: true }],
          upload: { staticDir: path.resolve(dirname, '../../dev/media') },
        },
      ],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_CONTENT_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_content',
        },
        push: true,
        schemaName: 'fallback',
      }),
      editor: lexicalEditor(),
      localization: {
        defaultLocale: 'en',
        fallback: true,
        locales: [
          { code: 'en', label: 'English' },
          { code: 'es', label: 'Español' },
          { code: MEXICAN, fallbackLocale: 'es', label: 'Español (México)' },
        ],
      },
      plugins: content({
        access,
        albums: {
          staticDir: path.resolve(dirname, '../../dev/album-photos'),
        },
        notify: { legal: () => [] },
      }),
      secret: process.env.PAYLOAD_SECRET || 'pravaha-content-fallback',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: 'fallback-locale',
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Writes the Spanish words of a document first written in English. */
const inSpanish = (
  collection: string,
  id: number | string,
  data: Record<string, unknown>,
) =>
  payload.update({
    collection: collection as never,
    data: data as never,
    id,
    locale: 'es',
    overrideAccess: true,
  })

const publishedAlbum = async () => {
  const album = (await payload.create({
    collection: 'albums',
    data: {
      _status: 'published',
      access: 'public',
      date: '2026-08-01',
      slug: `fallback-album-${stamp}`,
      title: `Summer fair ${stamp}`,
    } as never,
    overrideAccess: true,
  })) as unknown as { id: string; slug: string }
  await inSpanish('albums', album.id, { title: `Feria de verano ${stamp}` })
  return album
}

let album: { id: string; slug: string }

beforeAll(async () => {
  album = await publishedAlbum()
})

describe('a language that falls back to another', () => {
  it('reads a global in the language it falls back to', async () => {
    await payload.updateGlobal({
      slug: 'header',
      data: { navItems: [{ label: `Home ${stamp}` }] } as never,
      overrideAccess: true,
    })
    const header = await payload.findGlobal({
      slug: 'header',
      depth: 0,
      overrideAccess: true,
    })
    await payload.updateGlobal({
      slug: 'header',
      data: {
        navItems: [{ id: header.navItems![0]!.id, label: `Inicio ${stamp}` }],
      } as never,
      locale: 'es',
      overrideAccess: true,
    })

    expect(
      (await getGlobalAsVisitor(payload, 'header', 'es')).navItems,
    ).toMatchObject([{ label: `Inicio ${stamp}` }])
    expect(
      (await getGlobalAsVisitor(payload, 'header', MEXICAN)).navItems,
    ).toMatchObject([{ label: `Inicio ${stamp}` }])
  })

  it('reads the albums in the language they fall back to', async () => {
    const reader = { locale: MEXICAN, payload, user: undefined }

    const albums = await getAlbums(reader, {
      where: { id: { equals: album.id } },
    })
    expect(albums.map(({ title }) => title)).toEqual([
      `Feria de verano ${stamp}`,
    ])
    expect((await getAlbum(reader, album.slug))?.album.title).toBe(
      `Feria de verano ${stamp}`,
    )
  })

  it('lists items in the language they fall back to', async () => {
    const entry = getListableRegistrations(payload).find(
      ({ collection }) => collection === 'albums',
    )!
    const items = await getCollectionListingItems(payload, entry, {
      locale: MEXICAN,
      where: { id: { equals: album.id } },
    })
    expect(items.map(({ title }) => title)).toEqual([
      `Feria de verano ${stamp}`,
    ])

    // The same, read as a collection whose documents recur.
    const start = '2026-08-01T10:00:00.000Z'
    const recurring = await getCollectionListingItems(
      payload,
      { ...entry, occurrences: () => [{ start }] },
      {
        locale: MEXICAN,
        where: { id: { equals: album.id } },
        window: { from: '2026-07-30T00:00:00.000Z' },
      },
    )
    expect(recurring.map(({ title }) => title)).toEqual([
      `Feria de verano ${stamp}`,
    ])
  })

  it('reads a picked quote in the language it falls back to', async () => {
    const quote = (await payload.create({
      collection: 'quotes',
      data: {
        _status: 'published',
        checked: { against: 'Collected Talks, vol. 1', by: 'An editor' },
        text: `Begin where you are ${stamp}`,
      } as never,
      overrideAccess: true,
    })) as unknown as { id: string }
    await inSpanish('quotes', quote.id, {
      text: `Empieza donde estás ${stamp}`,
    })

    expect(
      (await getStoredSaying(payload, { quote: quote.id }, 'es'))?.text,
    ).toBe(`Empieza donde estás ${stamp}`)
    expect(
      (await getStoredSaying(payload, { quote: quote.id }, MEXICAN))?.text,
    ).toBe(`Empieza donde estás ${stamp}`)
  })

  it('names the legal documents in the language they fall back to', async () => {
    const body = await buildLegalBodyFromTemplate(
      payload,
      '# Terms\n\nThe terms.',
    )
    const terms = (await payload.create({
      collection: 'legal-documents',
      data: {
        _status: 'published',
        body: body as never,
        effectiveDate: new Date().toISOString(),
        slug: `terms-${stamp}`,
        title: `Terms of use ${stamp}`,
        type: 'terms',
        version: '1.0',
      },
      overrideAccess: true,
    })) as unknown as { id: string }
    await inSpanish('legal-documents', terms.id, {
      body,
      title: `Condiciones de uso ${stamp}`,
    })

    const { getCachedLegalDocuments } = createLegalDocuments(
      async () => payload,
    )
    const links = await getCachedLegalDocuments(MEXICAN)()
    await payload.delete({
      collection: 'legal-documents',
      id: terms.id,
      overrideAccess: true,
    })
    expect(links.filter(({ slug }) => slug === `terms-${stamp}`)).toEqual([
      { slug: `terms-${stamp}`, title: `Condiciones de uso ${stamp}` },
    ])
  })
})
