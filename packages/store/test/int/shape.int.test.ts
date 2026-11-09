import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getLocalI18n, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config from '../../dev/payload.config'
import { storeOptions } from '../../src/options'
import { storePlugin } from '../../src/plugin'

/**
 * The plugin's shape under Pravaha: the options it was given
 * held on the config with the roles answering the site's permissions, each rule
 * the module puts on the ecommerce plugin's collections declared for what
 * it is, the panel worded from its namespace, and the refusal to boot
 * without the payment plugin, which holds the card processor and the inbox.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('storePlugin()', () => {
  it('holds the options it was given, the roles answering the app’s permissions', () => {
    const options = storeOptions(payload)
    // The site's roles answer its permissions: the superuser works the
    // orders, an account with no grant does not.
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    const superuser = { grants: [{ role: 'superuser' }] }
    expect(options.access.manageOrders(asking(superuser))).toBe(true)
    expect(options.access.manageStoreSettings(asking({ grants: [] }))).toBe(
      false,
    )
    expect(options.payAtPickup).toBe(true)
    expect(options.currency.code).toBe('USD')
    expect(options.weightUnit).toBe('g')
    expect(options.slugs).toEqual({ media: 'media', users: 'users' })
  })

  it('words the panel from its namespace, each option by its stored value, a unit by its name', async () => {
    const i18n = await getLocalI18n({ config: payload.config, language: 'en' })
    const t = i18n.t as (key: string, vars?: Record<string, string>) => string
    expect(t('store:fulfillment.methods.pickup')).toBe('Pick up in person')
    expect(t('store:payment.statuses.authorized')).toMatch(/^Authorized/)
    expect(
      t('store:storeSettings.bandUpToDescription', {
        unit: t('store:weightUnits.g'),
      }),
    ).toBe('Up to this many grams.')
    // A select's options carry the stored values, worded at render time.
    const orders = payload.collections.orders.config
    const method = orders.fields.find(
      (field) => fieldAffectsData(field) && field.name === 'fulfillmentMethod',
    )
    expect(
      method && 'options' in method
        ? method.options.map((option) =>
            typeof option === 'string' ? option : option.value,
          )
        : [],
    ).toEqual(['ship', 'pickup'])
    // The group is a per-language record, the one label Payload takes as one,
    // in the languages Payload's panel has.
    expect(payload.collections.coupons.config.admin.group).toEqual(
      Object.fromEntries(
        ['bn-BD', 'bn-IN', 'en', 'es', 'fr'].map((language) => [
          language,
          'Ecommerce',
        ]),
      ),
    )
  })

  it('refuses to boot without the payment plugin, naming the card processor as the reason', async () => {
    await expect(
      buildConfig({
        collections: [{ slug: 'users', auth: true, fields: [] }],
        db: postgresAdapter({ pool: { connectionString: 'postgres://x' } }),
        plugins: [
          storePlugin({
            access: {
              manageProducts: () => true,
              manageInventory: () => true,
              manageStoreSettings: () => true,
              manageOrders: () => true,
            },
            notify: { orders: () => [] },
          }),
        ],
        secret: 'standalone',
      }),
    ).rejects.toThrow(/paymentPlugin/)
  })
})
