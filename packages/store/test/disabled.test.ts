import { describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  type CollectionConfig,
  type Config,
  type Field,
  type PayloadRequest,
  type Plugin,
} from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

import { locationPlugin } from '@pravahaone/payload-location'
import { paymentPlugin } from '@pravahaone/payload-payment'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import {
  captureOnFulfillment,
  sendCollectedEmailOnChange,
  sendReadyEmailOnChange,
  sendShippedEmailOnChange,
} from '../src/hooks/fulfillment'
import {
  settleStatusChange,
  sendManualCancellationNotice,
} from '../src/hooks/status-change'
import { deleteAbandonedCheckoutsTask } from '../src/jobs/abandoned-checkouts'
import {
  captureHoldTask,
  cancelLapsedOrderTask,
  remindStaffTask,
} from '../src/jobs/hold'
import { storePlugin } from '../src/plugin'
import { deleteCheckoutsOnErasure } from '../src/users/delete-checkouts-on-erasure'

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

/** The store plugin, paid at pickup where there are locations. */
const getStore = (places: boolean, disabled?: boolean) =>
  storePlugin({
    access: {
      manageInventory: allowed,
      manageOrders: allowed,
      manageProducts: allowed,
      manageStoreSettings: allowed,
    },
    ...(disabled === undefined ? {} : { disabled }),
    notify: { orders: () => [] },
    payAtPickup: places,
  })

/** The app's own collections, new each time, since sanitizing changes them. */
const getCollections = (): NonNullable<Config['collections']> => [
  { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
  { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
]

/** An app's config after the plugins before the store, new each call. */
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

/** The app's config after the store plugin, and the config it was given. */
const build = async (places: boolean, disabled?: boolean) => {
  const base = await app(places)
  const before = {
    custom: getCopy(base.custom),
    endpoints: [...(base.endpoints ?? [])],
    hooks: Object.fromEntries(
      (base.collections ?? []).map(({ hooks, slug }) => [
        slug,
        hooks && { ...hooks },
      ]),
    ),
    onInit: base.onInit,
  }
  const plugin = getStore(places, disabled)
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
    plugins: [...getPlugins(places), getStore(places, disabled)],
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
      ? (field.blocks ?? []).map((block) =>
          typeof block === 'string'
            ? block
            : [block.slug, getNames(block.fields)],
        )
      : []),
  ])

/** The database's shape: each collection's and global's slug and fields. */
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

/** Every `ui` field at any depth: the admin components a collection shows. */
const getUiFields = (fields: readonly Field[]): Field[] =>
  fields.flatMap((field) => [
    ...(field.type === 'ui' ? [field] : []),
    ...(fieldHasSubFields(field) ? getUiFields(field.fields) : []),
    ...(field.type === 'tabs'
      ? field.tabs.flatMap((tab) => getUiFields(tab.fields))
      : []),
  ])

/** The collections the ecommerce plugin makes, which the store shapes. */
const ECOMMERCE = [
  'products',
  'variants',
  'variantTypes',
  'variantOptions',
  'carts',
  'orders',
  'transactions',
]

const STORE_KEY = 'pravaha.store'

const findCollection = (config: Config, slug: string) =>
  config.collections?.find((collection) => collection.slug === slug) as
    | CollectionConfig
    | undefined

describe.each([
  ['with the location plugin and payment at pickup', true],
  ['without the location plugin', false],
])('the `disabled` option, %s', (_, places) => {
  it('keeps the same collections, globals and fields', async () => {
    const on = await build(places)
    const off = await build(places, true)
    expect(getSchema(off.config)).toEqual(getSchema(on.config))
    // The payment methods name the values of a transaction's method.
    const transactions = getSchema(on.config).collections.find(
      ([slug]) => slug === 'transactions',
    )
    expect(JSON.stringify(transactions)).toContain(
      places ? '["paymentMethod",["stripe","pickup"]]' : '"stripe"',
    )
    expect(off.config.i18n).toEqual(on.config.i18n)
    expect(off.config.typescript?.schema?.length).toBe(
      on.config.typescript?.schema?.length,
    )
  })

  it("keeps Payload's own collections and globals, the jobs' task values too", async () => {
    const on = getSchema(await sanitized(places))
    const off = getSchema(await sanitized(places, true))
    expect(off).toEqual(on)
    const jobs = JSON.stringify(
      on.collections.find(([slug]) => slug === 'payload-jobs'),
    )
    for (const task of [
      'storeCaptureHold',
      'storeRemindStaff',
      'storeCancelLapsedOrder',
      'storeDeleteAbandonedCheckouts',
    ]) {
      expect(jobs).toContain(task)
    }
  })

  it('adds no endpoint, hook elsewhere, `onInit`, admin component or registration when true', async () => {
    const { before, config } = await build(places, true)
    expect(config.onInit).toBe(before.onInit)
    expect(config.endpoints ?? []).toEqual(before.endpoints)
    for (const slug of ECOMMERCE) {
      const collection = findCollection(config, slug)
      expect([slug, collection?.endpoints ?? []]).toEqual([slug, []])
      for (const field of getUiFields(collection?.fields ?? [])) {
        expect([slug, field.admin?.disabled]).toEqual([slug, true])
      }
    }
    // The site's accounts and locations keep their own hooks alone, but for
    // the erasure of an account, which still deletes the checkouts held.
    for (const [slug, hooks] of Object.entries(before.hooks)) {
      expect(findCollection(config, slug)?.hooks, slug).toEqual(
        slug === 'users'
          ? {
              ...hooks,
              beforeChange: [
                ...(hooks?.beforeChange ?? []),
                deleteCheckoutsOnErasure,
              ],
            }
          : hooks,
      )
    }
    // The payment plugin's registries: the Stripe events, refunds and the
    // inbox's targets. Only the options stay, which access reads.
    const { [STORE_KEY]: options, ...custom } = config.custom ?? {}
    expect(options).toMatchObject({ disabled: true })
    expect(custom).toEqual(before.custom)
  })

  it('sends no mail and calls no processor from an order when true', async () => {
    const { config } = await build(places, true)
    const hooks = Object.values(findCollection(config, 'orders')?.hooks ?? {})
      .flat()
      .filter(Boolean)
    for (const outward of [
      captureOnFulfillment,
      settleStatusChange,
      sendManualCancellationNotice,
      sendShippedEmailOnChange,
      sendReadyEmailOnChange,
      sendCollectedEmailOnChange,
    ]) {
      expect(hooks).not.toContain(outward)
    }
  })

  it('adds them when false or left out', async () => {
    for (const disabled of [false, undefined]) {
      const { before, config } = await build(places, disabled)
      expect(config.onInit).not.toBe(before.onInit)
      expect(config.endpoints?.length).toBeGreaterThan(before.endpoints.length)
      expect(findCollection(config, 'carts')?.endpoints).not.toEqual([])
      expect(findCollection(config, 'orders')?.endpoints).not.toEqual([])
      const ui = getUiFields(findCollection(config, 'orders')?.fields ?? [])
      expect(ui.length).toBeGreaterThan(0)
      expect(ui.every((field) => !field.admin?.disabled)).toBe(true)
      const hooks = Object.values(findCollection(config, 'orders')?.hooks ?? {})
        .flat()
        .filter(Boolean)
      expect(hooks).toContain(captureOnFulfillment)
      expect(hooks).toContain(sendShippedEmailOnChange)
      const { [STORE_KEY]: options, ...custom } = config.custom ?? {}
      expect(options).toMatchObject({ disabled: false })
      expect(custom).not.toEqual(before.custom)
    }
  })
})

describe("the store's tasks while the plugin is disabled", () => {
  it('charge, remind and cancel nothing: no order is read, charged or told', async () => {
    const { config } = await build(false, true)
    const touched: string[] = []
    const record = (name: string) => () => {
      touched.push(name)
      throw new Error(`${name} was called`)
    }
    const req = {
      payload: {
        config,
        delete: record('delete'),
        find: record('find'),
        findByID: record('findByID'),
        sendEmail: record('sendEmail'),
        update: record('update'),
      },
    } as unknown as PayloadRequest
    const run = (task: { handler: unknown }, input: object) =>
      (task.handler as (args: object) => Promise<{ output: unknown }>)({
        input,
        job: {},
        req,
        tasks: {},
      })
    const order = { orderId: '1' }
    expect(await run(captureHoldTask, order)).toEqual({
      output: { result: 'disabled' },
    })
    expect(await run(remindStaffTask, { ...order, day: 3 })).toEqual({
      output: { result: 'disabled' },
    })
    expect(await run(cancelLapsedOrderTask, order)).toEqual({
      output: { result: 'disabled' },
    })
    expect(touched).toEqual([])
  })

  it('still delete the checkouts and carts kept past their retention', async () => {
    const { config } = await build(false, true)
    const deleted: string[] = []
    const req = {
      payload: {
        config,
        delete: ({ collection }: { collection: string }) => {
          deleted.push(collection)
          return { docs: [{ id: `${collection}-1` }] }
        },
        find: ({ collection }: { collection: string }) => ({
          docs: collection === 'carts' ? [{ id: 'cart-1' }] : [],
        }),
      },
    } as unknown as PayloadRequest
    const output = await (
      deleteAbandonedCheckoutsTask.handler as unknown as (args: object) => {
        output: unknown
      }
    )({ input: {}, job: {}, req, tasks: {} })
    expect(output).toEqual({ output: { deleted: 2 } })
    expect(deleted).toEqual(['transactions', 'carts'])
  })
})
