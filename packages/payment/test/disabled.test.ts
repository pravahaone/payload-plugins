import { describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, type Config, type Field } from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

import { EXAMPLE_BANK } from '../dev/bank'
import { getPaymentOptions, paymentPlugin } from '../src'
import {
  stripeAdapter,
  stripeBankFeed,
  isStripeConfigured,
  getStripeWebhooks,
} from '../src/stripe'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

/** An app with the accounts and uploads the plugin needs, and nothing else. */
const app = (): Config =>
  ({
    collections: [
      { slug: 'users', auth: true, fields: [] },
      { slug: 'media', fields: [], upload: true },
    ],
  }) as unknown as Config

const getPlugin = (disabled?: boolean) =>
  paymentPlugin({
    access: {
      managePaymentInstructions: () => true,
      reconcilePayments: () => true,
    },
    bank: {
      feed: stripeBankFeed({ profile: EXAMPLE_BANK }),
      profiles: [EXAMPLE_BANK],
    },
    disabled,
    processors: [
      stripeAdapter({ secretKey: 'sk_test_fake', webhookSecret: 'whsec_x' }),
    ],
  })

/** The config the plugin returns, before Payload sanitizes it. */
const build = async (disabled?: boolean): Promise<Config> =>
  getPlugin(disabled)(app())

/**
 * The config as Payload sanitizes it, with the collections and globals
 * Payload adds itself. The adapter connects only on init, which never runs.
 */
const sanitized = async (disabled?: boolean) =>
  buildConfig({
    ...app(),
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/unused' },
    }),
    plugins: [getPlugin(disabled)],
    secret: 'unused',
  })

/**
 * Every named field with its type, or a select's values, by its path through
 * groups, arrays, rows and tabs.
 */
const getNames = (fields: readonly Field[], prefix = ''): string[] =>
  fields.flatMap((field): string[] => {
    const name =
      fieldAffectsData(field) || field.type === 'ui'
        ? `${prefix}${field.name}`
        : ''
    const inner = name ? `${name}.` : prefix
    const own = !name
      ? ''
      : field.type === 'select' || field.type === 'radio'
        ? `${name}: ${field.options
            .map((option) =>
              typeof option === 'string' ? option : option.value,
            )
            .join('|')}`
        : `${name}: ${field.type}`
    if (field.type === 'tabs') {
      return field.tabs.flatMap((tab) =>
        getNames(tab.fields, tabHasName(tab) ? `${inner}${tab.name}.` : inner),
      )
    }
    if (fieldHasSubFields(field)) {
      return [...(own ? [own] : []), ...getNames(field.fields, inner)]
    }
    return own ? [own] : []
  })

/** The schema a config gives the database: slugs and their fields. */
const getSchema = (config: Config) => ({
  collections: (config.collections ?? []).map(
    ({ fields, slug }): [string, string[]] => [slug, getNames(fields)],
  ),
  globals: (config.globals ?? []).map(
    ({ fields, slug }): [string, string[]] => [slug, getNames(fields)],
  ),
})

describe('paymentPlugin({ disabled: true })', () => {
  it('adds the same collections and fields as when enabled', async () => {
    const enabled = await build()
    const disabled = await build(true)
    expect(getSchema(disabled)).toEqual(getSchema(enabled))
    expect(
      getSchema(disabled).collections.find(([slug]) => slug === 'users'),
    ).toEqual(['users', ['stripeCustomerId: text']])
  })

  it("leaves Payload's own tables as they are, the jobs' task column too", async () => {
    const enabled = getSchema((await sanitized()) as unknown as Config)
    const disabled = getSchema((await sanitized(true)) as unknown as Config)
    expect(disabled).toEqual(enabled)
    // The tasks name the values of the jobs collection's task column.
    expect(
      enabled.collections
        .find(([slug]) => slug === 'payload-jobs')?.[1]
        ?.some((field) => field.includes('paymentSettlePaidReport')),
    ).toBe(true)
  })

  it('adds no route, endpoint, command or start-up step', async () => {
    const enabled = await build()
    const disabled = await build(true)
    // The enabled build has each, so the disabled one is a real contrast.
    expect(enabled.endpoints?.length).toBeGreaterThan(0)
    expect(enabled.onInit).toBeTypeOf('function')
    expect(getStripeWebhooks(enabled).length).toBeGreaterThan(0)

    expect(disabled.endpoints ?? []).toEqual([])
    expect(disabled.onInit).toBeUndefined()
    expect(disabled.cli).toBeUndefined()
    expect(getStripeWebhooks(disabled)).toEqual([])
    for (const collection of disabled.collections ?? []) {
      expect([collection.slug, collection.endpoints ?? []]).toEqual([
        collection.slug,
        [],
      ])
    }
  })

  it('offers no processor, no bank feed or import and no act panel', async () => {
    const disabled = await build(true)
    // A plugin that charges asks this one, and finds no card processor;
    // the feed's scheduled tasks find no feed, and do nothing.
    expect(isStripeConfigured(disabled)).toBe(false)
    expect(getPaymentOptions(disabled).bank.feed).toBeUndefined()
    const own = (disabled.collections ?? []).filter(
      ({ slug }) => slug !== 'users' && slug !== 'media',
    )
    for (const collection of own) {
      expect([collection.slug, collection.admin?.components]).toEqual([
        collection.slug,
        undefined,
      ])
      for (const field of collection.fields) {
        if (field.type !== 'ui') continue
        expect([field.name, field.admin.disabled]).toEqual([field.name, true])
      }
    }
  })

  it('keeps the account hooks, which delete only its own rows', async () => {
    const users = (await build(true)).collections?.find(
      ({ slug }) => slug === 'users',
    )
    expect(users?.hooks?.beforeDelete).toHaveLength(2)
    expect(users?.hooks?.beforeChange).toHaveLength(1)
  })
})

describe("an app that turns Payload's CLI off", () => {
  it('keeps it off: the plugin adds no commands to it', async () => {
    const config = await getPlugin()({ ...app(), cli: false } as Config)
    expect(config.cli).toBe(false)
  })
})
