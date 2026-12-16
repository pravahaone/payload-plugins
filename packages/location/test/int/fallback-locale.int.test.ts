import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, type Payload } from 'payload'

import {
  content,
  searchIndex,
  type ContentAccess,
} from '@pravahaone/payload-content'

import { locationPlugin } from '../../src'
import { createLocationServer } from '../../src/server'

/**
 * The plugin's public reads follow the app's own fallback rules: a
 * language whose `fallbackLocale` is another language shows that
 * language's words where its own are missing, not the default language's.
 * A config of its own, under its own Postgres schema, since the dev config
 * has no such language.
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
const server = createLocationServer(async () => payload)

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      // The app's zone, which a new location starts in.
      admin: { timezones: { defaultTimezone: 'America/New_York' } },
      collections: [
        {
          slug: 'users',
          auth: true,
          fields: [{ name: 'name', type: 'text' }],
        },
        {
          slug: 'media',
          access: { read: () => true },
          fields: [{ name: 'alt', type: 'text' }],
          upload: { staticDir: path.resolve(dirname, '../../dev/media') },
        },
      ],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_LOCATION_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_location',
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
        ...content({ access, notify: { legal: () => [] } }),
        locationPlugin({
          // A development key, for this database alone.
          crypto: {
            encryptionKeys: ['pravaha-dev-only-field-encryption-key-0001'],
          },
          access: {
            updateTimezones: nobody,
            manageActivities: nobody,
            manageLegalEntities: nobody,
            manageLocations: nobody,
          },
          collections: ['pages'],
          pages: 'tree',
        }),
        searchIndex,
      ],
      secret: process.env.PAYLOAD_SECRET || 'pravaha-location-fallback',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: 'fallback-locale',
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a language that falls back to another', () => {
  it('reads a location in the language it falls back to', async () => {
    const location = await payload.create({
      collection: 'locations',
      data: {
        alternateName: `Community Center ${stamp}`,
        name: `Main Hall ${stamp}`,
        slug: `main-hall-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'locations',
      data: { alternateName: `Centro comunitario ${stamp}` } as never,
      id: location.id,
      locale: 'es',
      overrideAccess: true,
    })

    const read = (locale: string) =>
      server.getLocationBySlug({ locale, slug: `main-hall-${stamp}` })
    expect((await read('es'))?.alternateName).toBe(
      `Centro comunitario ${stamp}`,
    )
    expect((await read(MEXICAN))?.alternateName).toBe(
      `Centro comunitario ${stamp}`,
    )
  })

  // The footer's list reads only fields that are not localized (the name,
  // the slug, the address, a page's path), so no value can show the
  // fallback; what it asks Payload for is checked instead.
  it('leaves the footer list’s fallback to the app', async () => {
    const location = await payload.create({
      collection: 'locations',
      data: { name: `Side Hall ${stamp}`, slug: `side-hall-${stamp}` },
      overrideAccess: true,
    })
    const hub = await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        slug: 'locations',
        title: `Locations ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'pages',
      data: {
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [] }],
        location: location.id,
        parent: hub.id,
        slug: `side-hall-${stamp}`,
        title: `Side Hall ${stamp}`,
      } as never,
      overrideAccess: true,
    })

    const find = vi.spyOn(payload, 'find')
    try {
      const listed = await server.getLocations(MEXICAN)
      expect(
        listed.find(({ slug }) => slug === `side-hall-${stamp}`)?.hasPage,
      ).toBe(true)
      // The locations, then the pages that are their landing pages; neither
      // read names a fallback.
      expect(
        find.mock.calls.map(([args]) => [
          args.collection,
          'fallbackLocale' in args,
        ]),
      ).toEqual([
        ['locations', false],
        ['pages', false],
      ])
    } finally {
      find.mockRestore()
    }
  })
})
