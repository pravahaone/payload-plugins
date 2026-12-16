import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, type Payload } from 'payload'

import {
  contentPlugin,
  editorialRecords,
  formBuilder,
  seo,
} from '@pravahaone/payload-content'

import { publicationPlugin } from '../../src'
import {
  getEntries,
  getEntry,
  getPublication,
  getPublications,
  getSeries,
  getSeriesParts,
} from '../../src/server'

/**
 * The readers follow the app's own fallback rules: a language whose
 * `fallbackLocale` is another language shows that language's words where
 * its own are missing, not the default language's. A config of its own,
 * under its own Postgres schema, since the dev configs have no such
 * language.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** A language that falls back to Spanish, not to English. */
const MEXICAN = 'es-MX'

const nobody = () => false

let payload: Payload
const stamp = Date.now().toString(36)
// Nothing to generate: these tests read words, not books.
const quiet = { disableSideEffects: true }

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'media',
          fields: [{ name: 'alt', type: 'text' }],
          upload: {
            staticDir: path.resolve(dirname, '../../dev/standalone-media'),
          },
        },
        {
          slug: 'users',
          auth: true,
          fields: [{ name: 'name', type: 'text' }],
        },
      ],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PUBLICATION_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_publication',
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
      plugins: [
        contentPlugin({
          access: {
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
          },
          notify: { legal: () => [] },
        }),
        // What the content plugin is installed with, as in the standalone
        // config: the biographies a byline names, forms and meta.
        editorialRecords({ access: { write: nobody } }),
        formBuilder,
        seo,
        publicationPlugin({
          access: {
            managePublicationFiles: nobody,
            managePublications: nobody,
            readRestrictedPublications: nobody,
            deletePublicationFiles: nobody,
          },
          files: {
            staticDir: path.resolve(dirname, '../../dev/standalone-files'),
          },
        }),
      ],
      secret: process.env.PAYLOAD_SECRET || 'pravaha-publication-fallback',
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
  collection: 'publication-entries' | 'publications' | 'series',
  id: number | string,
  data: Record<string, unknown>,
) =>
  payload.update({
    collection,
    context: quiet,
    data: data as never,
    id,
    locale: 'es',
    overrideAccess: true,
  })

const reader = (locale: string) => ({ locale, payload, user: null })

let publication: { id: number | string }
let series: { id: number | string }

beforeAll(async () => {
  series = await payload.create({
    collection: 'series',
    data: { slug: `letters-${stamp}`, title: `Letters ${stamp}` } as never,
    overrideAccess: true,
  })
  await inSpanish('series', series.id, { title: `Cartas ${stamp}` })

  publication = await payload.create({
    collection: 'publications',
    context: quiet,
    data: {
      _status: 'published',
      access: 'public',
      kind: 'periodical',
      slug: `annual-${stamp}`,
      title: `Annual report ${stamp}`,
    } as never,
    overrideAccess: true,
  })
  await inSpanish('publications', publication.id, {
    _status: 'published',
    title: `Informe anual ${stamp}`,
  })

  const entry = await payload.create({
    collection: 'publication-entries',
    context: quiet,
    data: {
      _status: 'published',
      part: 1,
      publication: publication.id,
      series: series.id,
      slug: 'welcome',
      title: `Welcome ${stamp}`,
    } as never,
    overrideAccess: true,
  })
  await inSpanish('publication-entries', entry.id, {
    _status: 'published',
    title: `Bienvenida ${stamp}`,
  })
})

describe('a language that falls back to another', () => {
  it('reads the publications in the language they fall back to', async () => {
    expect((await getPublication(reader('es'), `annual-${stamp}`))?.title).toBe(
      `Informe anual ${stamp}`,
    )
    expect(
      (await getPublication(reader(MEXICAN), `annual-${stamp}`))?.title,
    ).toBe(`Informe anual ${stamp}`)

    const { docs } = await getPublications(reader(MEXICAN), { limit: 100 })
    expect(
      docs.filter(({ id }) => id === publication.id).map(({ title }) => title),
    ).toEqual([`Informe anual ${stamp}`])
  })

  it('reads the entries in the language they fall back to', async () => {
    const tree = await getEntries(reader(MEXICAN), publication.id)
    expect(tree.map(({ entry }) => entry.title)).toEqual([
      `Bienvenida ${stamp}`,
    ])
    const entryPath = tree[0]!.entry.path!
    expect(
      (await getEntry(reader(MEXICAN), publication.id, entryPath))?.title,
    ).toBe(`Bienvenida ${stamp}`)
  })

  it('reads a series and its parts in the language they fall back to', async () => {
    expect((await getSeries(reader(MEXICAN), `letters-${stamp}`))?.title).toBe(
      `Cartas ${stamp}`,
    )
    const parts = await getSeriesParts(reader(MEXICAN), series.id)
    expect(parts.map((part) => [part.title, part.publication.title])).toEqual([
      [`Bienvenida ${stamp}`, `Informe anual ${stamp}`],
    ])
  })
})
