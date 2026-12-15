import { describe, expect, it, vi } from 'vitest'

import type { Config, Field, SelectField } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { donationPlugin } from '../src/plugin'
import { donationsTarget } from '../src/server/inbox-target'

// Building the configs takes longer than vitest's five seconds while the
// workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const allowed = () => true

/** A site with the payment plugin and the donation plugin in `currency`. */
const siteIn = async (currency: string): Promise<Config> => {
  const plugins = [
    paymentPlugin({
      access: {
        managePaymentInstructions: allowed,
        reconcilePayments: allowed,
      },
      processors: [
        stripeAdapter({ secretKey: 'sk_test_fake', webhookSecret: 'whsec' }),
      ],
    }),
    donationPlugin({
      access: { manageDonations: allowed, readDonations: allowed },
      currency,
      letter: { logo: '/logo.svg' },
      notify: { failedPayments: () => [] },
      receipt: { issuer: { legalName: 'Example Organization' } },
    }),
  ]
  let config = {
    collections: [
      { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
      { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
    ],
    plugins,
    secret: 'currency',
  } as Config
  for (const plugin of plugins) config = await plugin(config)
  return config
}

const findCurrencyField = (config: Config, slug: string) =>
  config.collections
    ?.find((collection) => collection.slug === slug)
    ?.fields.find(
      (field: Field) => fieldAffectsData(field) && field.name === 'currency',
    ) as SelectField

describe('a site in a currency other than the first four', () => {
  it('starts in rupees and in yen, and its rows take that currency', async () => {
    for (const currency of ['inr', 'jpy']) {
      const config = await siteIn(currency)
      for (const slug of ['donations', 'recurring-donations']) {
        const field = findCurrencyField(config, slug)
        expect(field.defaultValue).toBe(currency)
        expect(field.options).toContainEqual({
          label: currency.toUpperCase(),
          value: currency,
        })
      }
    }
  })
})

describe('a payment in the inbox', () => {
  it('is offered no donation when its code is not a currency', async () => {
    expect(
      await donationsTarget.suggest!({
        member: 7,
        payment: { currency: 'XYZ' },
      } as never),
    ).toEqual([])
  })
})
