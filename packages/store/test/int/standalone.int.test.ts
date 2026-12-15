import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type CollectionConfig, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { getAllocationTargets } from '@pravahaone/payload-payment'
import { getStripeWebhooks } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/standalone.config'
import { getStoreOptions } from '../../src/options'

/**
 * The plugin in a site that is not Pravaha: no registry on the config, the
 * site's options held, the collection and the global overridden, the
 * ecommerce plugin's collections installed on the site's auth collection,
 * the processor's events and the inbox target registered with the payment
 * plugin, and nothing registered with a platform that is not there.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const getCollection = (slug: string): CollectionConfig =>
  (payload.collections as Record<string, { config: CollectionConfig }>)[slug]!
    .config

describe('storePlugin() without pravaha()', () => {
  it('boots with no registry on the config', () => {
    expect(payload.config.custom?.pravaha).toBeUndefined()
  })

  it('holds the app’s options, and the app’s permissions answer', () => {
    const options = getStoreOptions(payload)
    expect(options.currency.code).toBe('EUR')
    expect(options.weightUnit).toBe('oz')
    expect(options.payAtPickup).toBe(true)
    expect(options.slugMap).toEqual({ media: 'media', users: 'users' })
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.manageOrders(asking({ id: 1 }))).toBe(true)
    expect(options.access.manageOrders(asking(null))).toBe(false)
  })

  it('puts the payment plugin’s guarded customer id in place of the app’s own', () => {
    // One field of the name: Payload refuses a second at boot.
    const field = payload.collections.users!.config.fields.find(
      (field) => fieldAffectsData(field) && field.name === 'stripeCustomerId',
    )
    expect(field).toMatchObject({ admin: { readOnly: true } })
  })

  it('keeps the customer id out of an account’s own create', async () => {
    // The standalone site's accounts sign in with a password; the dev
    // types are Pravaha's, whose accounts have none.
    const author = await payload.create({
      collection: 'users',
      data: {
        email: 'author@standalone.test',
        password: 'standalone-pass-1',
      } as never,
      overrideAccess: true,
    })
    const created = await payload.create({
      collection: 'users',
      data: {
        email: 'forger@standalone.test',
        password: 'standalone-pass-1',
        stripeCustomerId: 'cus_forged',
      } as never,
      overrideAccess: false,
      user: author,
    })
    const stored = await payload.findByID({
      collection: 'users',
      id: created.id,
      overrideAccess: true,
    })
    expect(stored.stripeCustomerId ?? null).toBeNull()
  })

  it('installs its collections as the app would have them, and no global', () => {
    const coupons = getCollection('coupons')
    expect(coupons.admin?.group).toBe('Standalone')
    expect(
      coupons.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'appField',
      ),
    ).toBe(true)
    // Every rule of the store is an option; it adds no global of its own.
    expect(
      payload.config.globals
        .map(({ slug }) => slug)
        .filter((slug) => slug.startsWith('store')),
    ).toEqual([])
    for (const slug of [
      'products',
      'variants',
      'variantTypes',
      'variantOptions',
      'carts',
      'orders',
      'transactions',
      'categories',
      'product-collections',
    ]) {
      expect(payload.collections[slug as never], slug).toBeDefined()
    }
    // The ecommerce plugin's customers are the site's auth collection,
    // which the plugin extended with the cart join.
    expect(
      getCollection('users').fields.some(
        (field) => fieldAffectsData(field) && field.name === 'cart',
      ),
    ).toBe(true)
  })

  it('brings no spreadsheets: Payload’s import-export plugin is the app’s to add', () => {
    for (const slug of ['exports', 'imports']) {
      expect(payload.collections[slug as never], slug).toBeUndefined()
    }
    expect(
      payload.config.endpoints.some((endpoint) =>
        /import|export/.test(endpoint.path),
      ),
    ).toBe(false)
  })

  it('registers with the payment plugin', () => {
    expect(getStripeWebhooks(payload).map((entry) => entry.owner)).toContain(
      'store',
    )
    expect(getAllocationTargets(payload).map((target) => target.key)).toContain(
      'store.orders',
    )
  })
})
