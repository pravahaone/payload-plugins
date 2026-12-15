import { describe, expect, it, vi } from 'vitest'

import type { Config } from 'payload'

import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { resolveStoreOptions, type StoreOptions } from '../src/options'
import { storePlugin } from '../src/plugin'

// Building a config takes longer than vitest's five seconds while the
// workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const allowed = () => true

/** The options a site must give, and nothing else. */
const required: StoreOptions = {
  access: {
    manageInventory: allowed,
    manageOrders: allowed,
    manageProducts: allowed,
    manageStoreSettings: allowed,
  },
  notify: { orders: () => [] },
}

/** Resolves the required options with `more`, for `expect(...).toThrow`. */
const resolving = (more: Partial<StoreOptions>, defaultLocale?: string) => () =>
  resolveStoreOptions({ ...required, ...more }, defaultLocale)

/** A shipping rate that passes every check, to change one part of. */
const domestic = {
  label: { en: 'Domestic', es: 'Nacional' },
  countries: ['US'],
  freeAbove: 20000,
  bands: [
    { upTo: 500, amount: 400 },
    { upTo: 2000, amount: 900 },
  ],
}

/** The payment plugin's config, which the store plugin needs before it. */
const paidConfig = async (more: Partial<Config> = {}): Promise<Config> => {
  const payment = paymentPlugin({
    access: {
      managePaymentInstructions: allowed,
      reconcilePayments: allowed,
    },
    processors: [
      stripeAdapter({ secretKey: 'sk_test_fake', webhookSecret: 'whsec' }),
    ],
  })
  return payment({
    collections: [
      { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
      { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
    ],
    plugins: [payment],
    secret: 'options',
    ...more,
  } as Config)
}

describe('the store’s tax and volume discount options', () => {
  it('start with no tax rates, no tiers, no shipping rates, and prices that do not hold the tax', () => {
    expect(resolveStoreOptions(required)).toMatchObject({
      pricesIncludeTax: false,
      shippingRates: [],
      taxRates: [],
      volumeTiers: [],
    })
  })

  it('are kept as the site gives them', () => {
    expect(
      resolveStoreOptions({
        ...required,
        pricesIncludeTax: true,
        taxRates: [
          { country: 'US', percent: 5 },
          { country: 'US', region: 'IL', percent: 10 },
          { country: 'US', percent: 2, taxClass: 'reduced' },
        ],
        volumeTiers: [
          { threshold: 5000, percent: 5 },
          { threshold: 10000, percent: 10 },
        ],
      }),
    ).toMatchObject({
      pricesIncludeTax: true,
      taxRates: [
        { country: 'US', percent: 5 },
        { country: 'US', region: 'IL', percent: 10 },
        { country: 'US', percent: 2, taxClass: 'reduced' },
      ],
      volumeTiers: [
        { threshold: 5000, percent: 5 },
        { threshold: 10000, percent: 10 },
      ],
    })
  })

  it('refuse a tax rate’s percent outside 0 to 100', () => {
    expect(
      resolving({
        taxRates: [
          { country: 'US', percent: 5 },
          { country: 'GB', percent: 120 },
        ],
      }),
    ).toThrow(
      'store: taxRates[1].percent must be a number from 0 to 100, not 120.',
    )
    expect(resolving({ taxRates: [{ country: 'US', percent: -1 }] })).toThrow(
      'store: taxRates[0].percent must be a number from 0 to 100, not -1.',
    )
  })

  it('refuse a tier’s percent outside 0 to 100', () => {
    expect(
      resolving({ volumeTiers: [{ threshold: 5000, percent: 150 }] }),
    ).toThrow(
      'store: volumeTiers[0].percent must be a number from 0 to 100, not 150.',
    )
  })

  it('refuse a tier whose threshold is not above 0', () => {
    expect(resolving({ volumeTiers: [{ threshold: 0, percent: 5 }] })).toThrow(
      'store: volumeTiers[0].threshold must be a number above 0, not 0.',
    )
  })

  it('refuse tiers whose thresholds do not rise', () => {
    expect(
      resolving({
        volumeTiers: [
          { threshold: 5000, percent: 5 },
          { threshold: 5000, percent: 10 },
        ],
      }),
    ).toThrow(
      'store: volumeTiers[1].threshold must be above volumeTiers[0].threshold, 5000, not 5000.',
    )
  })

  it('refuse a country that is not a country code', () => {
    expect(resolving({ taxRates: [{ country: 'USA', percent: 5 }] })).toThrow(
      'store: taxRates[0].country must be a two-letter country code such as US, not "USA".',
    )
  })

  it('refuse a region that is not a code of its country', () => {
    expect(
      resolving({
        taxRates: [{ country: 'US', region: 'Illinois', percent: 10 }],
      }),
    ).toThrow(
      'store: taxRates[0].region must be the code of a state or province of US, not "Illinois".',
    )
    expect(
      resolving({ taxRates: [{ country: 'US', region: 'ZZ', percent: 10 }] }),
    ).toThrow('store: taxRates[0].region must be the code')
  })

  it('refuse a second rate for the same country, region and tax class', () => {
    expect(
      resolving({
        taxRates: [
          { country: 'US', region: 'IL', percent: 10 },
          { country: 'US', percent: 5 },
          { country: 'US', region: 'il', percent: 8 },
        ],
      }),
    ).toThrow(
      'store: taxRates[2] is a second rate for taxRates[0]’s country, region and tax class; keep one.',
    )
    expect(
      resolving({
        taxRates: [
          { country: 'US', percent: 2, taxClass: 'reduced' },
          { country: 'US', percent: 3, taxClass: ' Reduced ' },
        ],
      }),
    ).toThrow('store: taxRates[1] is a second rate for taxRates[0]')
  })

  it('stop the boot when one is wrong', async () => {
    await expect(
      storePlugin({
        ...required,
        volumeTiers: [{ threshold: 5000, percent: 500 }],
      })(await paidConfig()),
    ).rejects.toThrow('store: volumeTiers[0].percent')
  })
})

describe('the store’s shipping rate options', () => {
  it('are kept as the site gives them', () => {
    expect(
      resolveStoreOptions({
        ...required,
        shippingRates: [
          domestic,
          { label: 'Abroad', bands: [{ upTo: 1000, amount: 2500 }] },
        ],
      }).shippingRates,
    ).toEqual([
      domestic,
      { label: 'Abroad', bands: [{ upTo: 1000, amount: 2500 }] },
    ])
  })

  it('refuse a rate with no band', () => {
    expect(resolving({ shippingRates: [{ ...domestic, bands: [] }] })).toThrow(
      'store: shippingRates[0].bands must hold at least one band.',
    )
  })

  it('refuse a band’s upTo below 1, or not above the band before it', () => {
    expect(
      resolving({
        shippingRates: [{ ...domestic, bands: [{ upTo: 0, amount: 400 }] }],
      }),
    ).toThrow(
      'store: shippingRates[0].bands[0].upTo must be a number of at least 1, not 0.',
    )
    expect(
      resolving({
        shippingRates: [
          {
            ...domestic,
            bands: [
              { upTo: 500, amount: 400 },
              { upTo: 500, amount: 900 },
            ],
          },
        ],
      }),
    ).toThrow(
      'store: shippingRates[0].bands[1].upTo must be above shippingRates[0].bands[0].upTo, 500, not 500.',
    )
  })

  it('refuse an amount or a free-above line that is not a whole number of at least 0', () => {
    expect(
      resolving({
        shippingRates: [{ ...domestic, bands: [{ upTo: 500, amount: 4.5 }] }],
      }),
    ).toThrow(
      'store: shippingRates[0].bands[0].amount must be a whole number of at least 0, not 4.5.',
    )
    expect(
      resolving({ shippingRates: [{ ...domestic, freeAbove: -1 }] }),
    ).toThrow(
      'store: shippingRates[0].freeAbove must be a whole number of at least 0, not -1.',
    )
  })

  it('refuse a country that is not a country code', () => {
    expect(
      resolving({ shippingRates: [{ ...domestic, countries: ['US', 'USA'] }] }),
    ).toThrow(
      'store: shippingRates[0].countries[1] must be a two-letter country code such as US, not "USA".',
    )
  })

  it('refuse a country in two rates, and two rates for everywhere else', () => {
    expect(
      resolving({
        shippingRates: [
          domestic,
          { ...domestic, label: 'North America', countries: ['CA', 'US'] },
        ],
      }),
    ).toThrow(
      'store: shippingRates[1].countries[1], "US", is in shippingRates[0] already; a country is in one rate at most.',
    )
    expect(
      resolving({
        shippingRates: [
          { ...domestic, countries: [] },
          { ...domestic, countries: undefined },
        ],
      }),
    ).toThrow(
      'store: shippingRates[1] names no countries, as shippingRates[0] does; one rate at most covers everywhere else.',
    )
  })

  it('refuse a label that is empty in the default locale', () => {
    expect(resolving({ shippingRates: [{ ...domestic, label: ' ' }] })).toThrow(
      'store: shippingRates[0].label must not be empty in the default locale, en.',
    )
    expect(
      resolving(
        { shippingRates: [{ ...domestic, label: { en: 'Domestic' } }] },
        'es',
      ),
    ).toThrow(
      'store: shippingRates[0].label must not be empty in the default locale, es.',
    )
  })

  it('read the default locale off the site’s localization at boot', async () => {
    const config = await paidConfig({
      localization: { defaultLocale: 'es', locales: ['en', 'es'] },
    })
    await expect(
      storePlugin({
        ...required,
        shippingRates: [{ ...domestic, label: { en: 'Domestic' } }],
      })(config),
    ).rejects.toThrow('default locale, es.')
  })
})

describe('the store plugin', () => {
  it('adds no global', async () => {
    const config = await storePlugin(required)(await paidConfig())
    expect((config.globals ?? []).map(({ slug }) => slug)).toEqual([])
  })
})
