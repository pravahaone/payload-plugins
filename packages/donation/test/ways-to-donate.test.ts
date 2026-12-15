import { describe, expect, it, vi } from 'vitest'

import type { Config } from 'payload'

import { locationPlugin } from '@pravahaone/payload-location'
import { paymentPlugin } from '@pravahaone/payload-payment'

import { resolveDonationOptions, type DonationOptions } from '../src/options'
import { donationPlugin } from '../src/plugin'

// Each test that builds a config takes longer than vitest's five seconds
// while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const access = { manageDonations: () => false, readDonations: () => false }

/** The options with these ways to donate, resolved as the plugin resolves them. */
const resolve = (options: Record<string, unknown>) =>
  resolveDonationOptions({
    access,
    ...options,
  } as unknown as DonationOptions)

describe('the other ways to donate, options of the plugin', () => {
  it('are none, with no introduction and no PayPal link by location, unless the site says', () => {
    expect(resolveDonationOptions({ access })).toMatchObject({
      paypalByLocation: [],
      waysToDonate: [],
      waysToDonateIntroduction: null,
    })
  })

  it('are kept as the site lists them', () => {
    const options = {
      paypalByLocation: [
        { link: 'https://paypal.example/outlet', location: 'outlet' },
      ],
      waysToDonate: [
        { kind: 'employer-matching', name: 'Benevity' },
        {
          kind: 'giving-platform',
          link: 'https://giving.example/fund',
          name: 'PayPal Giving Fund',
        },
        { contact: 'treasurer@example.org', kind: 'securities' },
        { kind: 'bequest', note: { en: 'Ask first.', es: 'Pregunte antes.' } },
        { kind: 'donor-advised-fund' },
      ],
      waysToDonateIntroduction: {
        en: 'Thank you for keeping the lamp lit.',
        es: 'Gracias por mantener la lámpara encendida.',
      },
    }
    expect(resolve(options)).toMatchObject(options)
  })

  it.each([
    [
      'a kind the plugin does not know',
      { waysToDonate: [{ kind: 'barter' }] },
      /waysToDonate\[0\]\.kind/,
    ],
    [
      'a giving platform with no name',
      {
        waysToDonate: [
          { kind: 'giving-platform', link: 'https://giving.example/fund' },
        ],
      },
      /waysToDonate\[0\]\.name/,
    ],
    [
      'a giving platform with no link',
      { waysToDonate: [{ kind: 'giving-platform', name: 'Benevity' }] },
      /waysToDonate\[0\]\.link/,
    ],
    [
      'a link that is not https',
      {
        waysToDonate: [
          { kind: 'employer-matching', link: 'http://matching.example' },
        ],
      },
      /waysToDonate\[0\]\.link/,
    ],
    [
      'a PayPal link by location with no location',
      { paypalByLocation: [{ link: 'https://paypal.example/x' }] },
      /paypalByLocation\[0\]\.location/,
    ],
    [
      'a PayPal link by location that is not https',
      {
        paypalByLocation: [
          { link: 'http://paypal.example/x', location: 'outlet' },
        ],
      },
      /paypalByLocation\[0\]\.link/,
    ],
  ])('refuse %s at start-up', (_, options, message) => {
    expect(() => resolve(options)).toThrow(message)
  })

  it('take a donor-advised fund with neither a sponsor nor a link', () => {
    expect(
      resolve({ waysToDonate: [{ kind: 'donor-advised-fund' }] }).waysToDonate,
    ).toEqual([{ kind: 'donor-advised-fund' }])
  })
})

describe('the donation plugin', () => {
  const allowed = () => true
  /** An app after the payment plugin, and the location plugin where `places`. */
  const app = async (places: boolean): Promise<Config> => {
    let config = {
      collections: [{ slug: 'users', auth: true, fields: [] }],
      secret: 'ways',
    } as unknown as Config
    const before = [
      paymentPlugin({
        access: {
          managePaymentInstructions: allowed,
          reconcilePayments: allowed,
        },
      }),
      ...(places
        ? [
            locationPlugin({
              access: {
                manageActivities: allowed,
                manageLegalEntities: allowed,
                manageLocations: allowed,
                updateTimezones: allowed,
              },
            }),
          ]
        : []),
    ]
    config.plugins = before
    for (const plugin of before) config = await plugin(config)
    return config
  }
  const donation = (options: Record<string, unknown>) =>
    donationPlugin({
      access,
      letter: { logo: '/logo.svg' },
      notify: { failedPayments: () => [] },
      ...options,
    } as unknown as DonationOptions)

  it('adds no global and boots where the payment plugin has none', async () => {
    const config = await donation({})(await app(true))
    expect((config.globals ?? []).map(({ slug }) => slug)).toEqual([])
  })

  it('refuses a PayPal link by location where the site has no locations', async () => {
    await expect(
      donation({
        paypalByLocation: [
          { link: 'https://paypal.example/x', location: 'outlet' },
        ],
        receipt: { issuer: { legalName: 'Example Organization' } },
      })(await app(false)),
    ).rejects.toThrow(/paypalByLocation/)
  })
})
