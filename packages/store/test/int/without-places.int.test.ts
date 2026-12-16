import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  buildConfig,
  getPayload,
  type CollectionConfig,
  type Payload,
  type SanitizedConfig,
} from 'payload'
import { fieldAffectsData, flattenTopLevelFields } from 'payload/shared'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { storePlugin } from '../../src'
import { getStoreOptions, type StoreOptions } from '../../src/options'
import { resolveRevenueLocation } from '../../src/payments/revenue-location'
import { createStoreServer } from '../../src/server'
import { resolveFulfillment } from '../../src/server/fulfillment'

/**
 * The plugin on its floor: payment alone, no
 * location plugin, so no pickup and no stock count (an order ships, its
 * method is `ship` alone, the checkout offers no place to collect at, a
 * payment names no location's revenue, and payment at pickup refuses the
 * boot), and no content or SEO plugin, so a product carries no `meta`
 * group. Its own Postgres schema in the package's database.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

const storeAccess: StoreOptions['access'] = {
  manageProducts: signedIn,
  manageInventory: signedIn,
  manageStoreSettings: signedIn,
  manageOrders: signedIn,
}

/** A site with accounts, uploads and payment, and nothing else. */
const configWith = (store: Partial<StoreOptions>): Promise<SanitizedConfig> =>
  buildConfig({
    collections: [
      {
        slug: 'media',
        fields: [{ name: 'alt', type: 'text' }],
        upload: {
          staticDir: path.resolve(dirname, '../../dev/without-places-media'),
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
      schemaName: 'without_places',
    }),
    editor: lexicalEditor(),
    plugins: [
      paymentPlugin({
        access: {
          managePaymentInstructions: signedIn,
          reconcilePayments: signedIn,
        },
        processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
      }),
      storePlugin({
        access: storeAccess,
        notify: { orders: () => [] },
        ...store,
      }),
    ],
    secret: 'pravaha-store-without-places',
    telemetry: false,
    typescript: { autoGenerate: false },
  })

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config: configWith({}) })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const getCollection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

/** Every field name a collection declares, at any depth. */
const namesIn = (fields: CollectionConfig['fields']): string[] =>
  [...JSON.stringify(fields).matchAll(/"name":"([^"]+)"/g)].map(
    ([, name]) => name!,
  )

describe('storePlugin() with payment alone', () => {
  it('boots, and says it has no places', () => {
    expect(payload.collections['locations' as never]).toBeUndefined()
    expect(getStoreOptions(payload).places).toBe(false)
  })

  it('gives a product no meta group without plugin-seo', () => {
    expect(getStoreOptions(payload).seo).toBe(false)
    expect(namesIn(getCollection('products').fields)).not.toContain('meta')
  })

  it('keeps no stock count and offers no pickup', () => {
    for (const slug of ['products', 'variants']) {
      const names = namesIn(getCollection(slug).fields)
      expect(names, slug).not.toContain('inventoryByLocation')
      expect(names, slug).not.toContain('inventory')
    }
    for (const slug of ['orders', 'transactions']) {
      const fields = getCollection(slug).fields
      expect(namesIn(fields), slug).not.toContain('pickupLocation')
      const method = flattenTopLevelFields(fields).find(
        (field) =>
          fieldAffectsData(field) && field.name === 'fulfillmentMethod',
      ) as { options: { value: string }[] }
      expect(method.options.map((option) => option.value)).toEqual(['ship'])
    }
  })

  it('lists no place to collect at, and refuses a pickup', async () => {
    const server = createStoreServer(async () => payload)
    expect(await server.getPickupLocations({ locale: 'en' })).toEqual([])
    await expect(
      resolveFulfillment({
        customerId: null,
        payload,
        request: { method: 'pickup' },
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('names no location’s revenue', async () => {
    expect(await resolveRevenueLocation(payload, null)).toBeUndefined()
  })

  it('refuses payment at pickup, which is taken at a location', async () => {
    await expect(configWith({ payAtPickup: true })).rejects.toThrow(
      /payment at pickup is taken at a location/,
    )
  })
})
