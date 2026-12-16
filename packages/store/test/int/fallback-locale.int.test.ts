import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, type Payload } from 'payload'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { storePlugin } from '../../src'
import { createStoreServer } from '../../src/server'

/**
 * The catalog's reads follow the app's own fallback rules: a language
 * whose `fallbackLocale` is another language shows that language's words
 * where its own are missing, not the default language's. A config of its
 * own, under its own Postgres schema, since the dev config has no such
 * language.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** A language that falls back to Spanish, not to English. */
const MEXICAN = 'es-MX'

const nobody = () => false

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'media',
          fields: [{ name: 'alt', type: 'text' }],
          upload: {
            staticDir: path.resolve(dirname, '../../dev/fallback-media'),
          },
        },
        {
          slug: 'users',
          auth: true,
          fields: [
            { name: 'name', type: 'text' },
            { name: 'stripeCustomerId', type: 'text' },
          ],
        },
      ],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_STORE_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_store',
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
        paymentPlugin({
          access: {
            managePaymentInstructions: nobody,
            reconcilePayments: nobody,
          },
          processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
        }),
        storePlugin({
          access: {
            manageProducts: nobody,
            manageInventory: nobody,
            manageStoreSettings: nobody,
            manageOrders: nobody,
          },
          notify: { orders: () => [] },
        }),
      ],
      secret: process.env.PAYLOAD_SECRET || 'pravaha-store-fallback',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: 'fallback-locale',
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Creates a document in English, then writes its Spanish words. */
const bilingual = async (
  collection: string,
  english: Record<string, unknown>,
  spanish: Record<string, unknown>,
) => {
  const created = (await payload.create({
    collection: collection as 'products',
    data: english as never,
    overrideAccess: true,
  })) as unknown as { id: string }
  await payload.update({
    collection: collection as 'products',
    data: spanish as never,
    id: created.id,
    locale: 'es',
    overrideAccess: true,
  })
  return created
}

describe('a language that falls back to another', () => {
  it('reads the catalog in the language it falls back to', async () => {
    const shelf = await bilingual(
      'categories',
      { slug: `books-${stamp}`, title: `Books ${stamp}` },
      { title: `Libros ${stamp}` },
    )
    const group = await bilingual(
      'product-collections',
      { slug: `gifts-${stamp}`, title: `Gifts ${stamp}` },
      { title: `Regalos ${stamp}` },
    )
    await bilingual(
      'products',
      {
        _status: 'published',
        categories: [shelf.id],
        collections: [group.id],
        slug: `daybook-${stamp}`,
        title: `Daybook ${stamp}`,
        weight: 100,
      },
      { _status: 'published', title: `Agenda ${stamp}` },
    )
    const {
      getCatalog,
      getProductBySlug,
      getProductCategories,
      getProductCollections,
      getPublishedProducts,
    } = createStoreServer(async () => payload)
    const titles = (docs: { title?: null | string }[]) =>
      docs.map(({ title }) => title).filter((title) => title?.endsWith(stamp))

    // The language it falls back to reads its own words.
    expect(
      (await getProductBySlug({ locale: 'es', slug: `daybook-${stamp}` }))
        ?.title,
    ).toBe(`Agenda ${stamp}`)

    expect(
      (await getProductBySlug({ locale: MEXICAN, slug: `daybook-${stamp}` }))
        ?.title,
    ).toBe(`Agenda ${stamp}`)
    expect(
      titles(
        await getPublishedProducts({
          locale: MEXICAN,
          where: { slug: { equals: `daybook-${stamp}` } },
        }),
      ),
    ).toEqual([`Agenda ${stamp}`])
    expect(titles(await getProductCategories({ locale: MEXICAN }))).toEqual([
      `Libros ${stamp}`,
    ])
    expect(titles(await getProductCollections({ locale: MEXICAN }))).toEqual([
      `Regalos ${stamp}`,
    ])

    const catalog = await getCatalog({
      category: `books-${stamp}`,
      collection: `gifts-${stamp}`,
      locale: MEXICAN,
    })
    expect(catalog.activeCategory?.title).toBe(`Libros ${stamp}`)
    expect(catalog.activeCollection?.title).toBe(`Regalos ${stamp}`)
    expect(titles(catalog.products)).toEqual([`Agenda ${stamp}`])
  })
})
