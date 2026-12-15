import { describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, type Config, type Field, type Plugin } from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

import { locationPlugin } from '@pravahaone/payload-location'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import { donationPlugin } from '../src/plugin'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const allowed = () => true

/** The payment plugin, and the location plugin where `places`. */
const getPlugins = (places: boolean): Plugin[] => [
  paymentPlugin({
    access: {
      managePaymentInstructions: allowed,
      reconcilePayments: allowed,
    },
    processors: [
      stripeAdapter({ secretKey: 'sk_test_fake', webhookSecret: 'whsec' }),
    ],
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

/** The donation plugin, with a receipt issuer where there are no locations. */
const buildDonationPlugin = (places: boolean, disabled?: boolean) =>
  donationPlugin({
    access: { manageDonations: allowed, readDonations: allowed },
    ...(disabled === undefined ? {} : { disabled }),
    letter: { logo: '/logo.svg' },
    notify: { failedPayments: () => [] },
    ...(places
      ? {}
      : { receipt: { issuer: { legalName: 'Example Organization' } } }),
  })

/** The app's own collections, new each time, since sanitizing changes them. */
const getCollections = (): NonNullable<Config['collections']> => [
  { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
  { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
]

/**
 * An app's config after the plugins before donation, built fresh each time:
 * the plugins change the config they are given, and the payments inbox
 * keeps its targets in an array on it.
 */
const app = async (places: boolean): Promise<Config> => {
  const plugins = getPlugins(places)
  let config = {
    collections: getCollections(),
    plugins,
    secret: 'disabled',
  } as Config
  for (const plugin of plugins) config = await plugin(config)
  return config
}

/** A copy two levels deep, since a registry may grow in place. */
const getCopy = (custom: Config['custom']) =>
  Object.fromEntries(
    Object.entries(custom ?? {}).map(([key, value]) => [
      key,
      Array.isArray(value)
        ? [...value]
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value).map(([name, held]) => [
                name,
                Array.isArray(held) ? [...held] : held,
              ]),
            )
          : value,
    ]),
  )

/** The app's config after the donation plugin, and the config it was given. */
const build = async (places: boolean, disabled?: boolean) => {
  const base = await app(places)
  const before = {
    custom: getCopy(base.custom),
    endpoints: base.endpoints,
    hooks: Object.fromEntries(
      (base.collections ?? []).map(({ hooks, slug }) => [
        slug,
        hooks && { ...hooks },
      ]),
    ),
    jobs: base.jobs,
    onInit: base.onInit,
  }
  const plugin = buildDonationPlugin(places, disabled)
  base.plugins = [...(base.plugins ?? []), plugin]
  const config = await plugin(base)
  return { before, config }
}

/**
 * The config as Payload sanitizes it, with the collections and globals
 * Payload adds itself, the jobs' tables among them. The adapter connects
 * only on init, which never runs.
 */
const sanitized = async (places: boolean, disabled?: boolean) =>
  (await buildConfig({
    collections: getCollections(),
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/unused' },
    }),
    plugins: [...getPlugins(places), buildDonationPlugin(places, disabled)],
    secret: 'unused',
  })) as unknown as Config

/** Each field's name at every depth, in order, with a select's values. */
const getNames = (fields: readonly Field[]): unknown[] =>
  fields.flatMap((field) => [
    ...(fieldAffectsData(field)
      ? [
          field.type === 'select' || field.type === 'radio'
            ? [
                field.name,
                field.options.map((option) =>
                  typeof option === 'string' ? option : option.value,
                ),
              ]
            : field.name,
        ]
      : []),
    ...(fieldHasSubFields(field) ? [getNames(field.fields)] : []),
    ...(field.type === 'tabs'
      ? field.tabs.map((tab) => [
          tabHasName(tab) ? tab.name : null,
          getNames(tab.fields),
        ])
      : []),
    ...(field.type === 'blocks'
      ? (field.blocks ?? []).map((block) => [
          block.slug,
          getNames(block.fields),
        ])
      : []),
  ])

/** The database's shape: each collection's and global's slug and field names. */
const getSchema = (config: Config) => ({
  collections: (config.collections ?? []).map(({ fields, slug }) => [
    slug,
    getNames(fields),
  ]),
  globals: (config.globals ?? []).map(({ fields, slug }) => [
    slug,
    getNames(fields),
  ]),
})

const DONATION_STORE = 'pravaha.donation'

describe.each([
  ['with the location plugin', true],
  ['without the location plugin', false],
])('the `disabled` option, %s', (_, places) => {
  it('keeps the same collections, globals and fields', async () => {
    const on = await build(places)
    const off = await build(places, true)
    expect(getSchema(off.config)).toEqual(getSchema(on.config))
    expect(getSchema(on.config).collections.map(([slug]) => slug)).toEqual(
      expect.arrayContaining(['donations', 'recurring-donations']),
    )
    // The ways to donate and the fee a donor may cover are options of the
    // plugin, not fields of a global.
    expect(getSchema(off.config).globals.map(([slug]) => slug)).not.toContain(
      'payment-instructions',
    )
    expect(off.config.i18n).toEqual(on.config.i18n)
  })

  it("keeps Payload's own collections and globals, the jobs' task values too", async () => {
    const on = getSchema(await sanitized(places))
    const off = getSchema(await sanitized(places, true))
    expect(off).toEqual(on)
    // The payment plugin's tasks are the values of the jobs' task column.
    const jobs = on.collections.find(([slug]) => slug === 'payload-jobs')
    expect(JSON.stringify(jobs)).toContain('paymentSettlePaidReport')
  })

  it('adds no endpoint, hook, job, `onInit` or registration when true', async () => {
    const { before, config } = await build(places, true)
    expect(config.onInit).toBe(before.onInit)
    expect(config.endpoints).toEqual(before.endpoints)
    expect(config.jobs).toEqual(before.jobs)
    for (const slug of ['donations', 'recurring-donations']) {
      const own = config.collections?.find((c) => c.slug === slug)
      expect(own?.endpoints, slug).toEqual([])
    }
    for (const [slug, hooks] of Object.entries(before.hooks)) {
      const collection = config.collections?.find((c) => c.slug === slug)
      expect(collection?.hooks, slug).toEqual(hooks)
    }
    // The payment plugin's registries: the Stripe events, refunds, the
    // inbox's targets and the donation recorder. Only the options stay, which
    // the collections' access reads.
    const { [DONATION_STORE]: options, ...custom } = config.custom ?? {}
    expect(options).toBeDefined()
    expect(custom).toEqual(before.custom)
  })

  it('adds them when false or left out', async () => {
    for (const disabled of [false, undefined]) {
      const { before, config } = await build(places, disabled)
      expect(config.onInit).not.toBe(before.onInit)
      expect(config.endpoints?.length).toBeGreaterThan(
        before.endpoints?.length ?? 0,
      )
      const donations = config.collections?.find((c) => c.slug === 'donations')
      expect(donations?.endpoints).not.toEqual([])
      const { [DONATION_STORE]: _options, ...custom } = config.custom ?? {}
      expect(custom).not.toEqual(before.custom)
    }
  })
})
