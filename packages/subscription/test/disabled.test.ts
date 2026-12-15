import { describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  type CollectionConfig,
  type Config,
  type Field,
  type Payload,
  type TaskConfig,
  type UIField,
} from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

import { subscriptionPlugin } from '../src'
import { scheduleIssue } from '../src/issues/create-issue'
import { collectDigestsTask } from '../src/jobs/collect-digests'
import { deleteUnconfirmedTask } from '../src/jobs/delete-unconfirmed'
import { sendIssueTask } from '../src/jobs/send-issue'
import {
  resolveSubscriptionOptions,
  getSubscriptionOptions,
  type SubscriptionAccess,
} from '../src/options'
import { getSubscribableTags } from '../src/subscribers/consent-fields'
import { suppressMailOnAccountChange } from '../src/users/suppress-mail-on-account-change'
import { resendWebhookEndpoint } from '../src/webhook/resend-webhook'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const allowed = () => true

const ACCESS: SubscriptionAccess = {
  manageIssueRecords: allowed,
  manageSubscribers: allowed,
  removeSuppressions: allowed,
  readIssues: allowed,
  resendIssues: allowed,
}

/**
 * The app's own collections, new each time: its accounts, the tags people
 * subscribe to, and drafted posts that mail on first publish.
 */
const getCollections = (): CollectionConfig[] => [
  { slug: 'users', auth: true, fields: [{ name: 'name', type: 'text' }] },
  {
    slug: 'tags',
    fields: [
      { name: 'title', type: 'text' },
      { name: 'slug', type: 'text' },
    ],
  },
  {
    slug: 'posts',
    access: { read: () => true, update: allowed },
    fields: [
      { name: 'title', type: 'text' },
      { name: 'slug', type: 'text' },
      { name: 'content', type: 'json' },
      { name: 'tags', type: 'relationship', hasMany: true, relationTo: 'tags' },
    ],
    versions: { drafts: true },
  },
]

const getPlugin = (disabled?: boolean) =>
  subscriptionPlugin({
    access: ACCESS,
    collections: ['posts'],
    ...(disabled === undefined ? {} : { disabled }),
  })

/** The app's config after the plugin, and what it held before. */
const build = async (disabled?: boolean) => {
  const plugin = getPlugin(disabled)
  const base = { collections: getCollections(), plugins: [plugin] } as Config
  const before = {
    access: Object.fromEntries(
      (base.collections ?? []).map(({ access, slug }) => [slug, access?.read]),
    ),
    custom: { ...base.custom },
    endpoints: base.endpoints,
    hooks: Object.fromEntries(
      (base.collections ?? []).map(({ hooks, slug }) => [slug, { ...hooks }]),
    ),
    onInit: base.onInit,
  }
  const config = await plugin(base)
  return { before, config }
}

/**
 * The config as Payload sanitizes it, with the collections and globals
 * Payload adds itself, the jobs' tables among them. The adapter connects
 * only on init, which never runs.
 */
const sanitized = async (disabled?: boolean) =>
  (await buildConfig({
    collections: getCollections(),
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/unused' },
    }),
    plugins: [getPlugin(disabled)],
    secret: 'unused',
  })) as unknown as Config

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

const findCollection = (config: Config, slug: string) =>
  config.collections?.find((collection) => collection.slug === slug)

/** Every `ui` field of a collection, at any depth. */
const getUiFields = (fields: readonly Field[]): UIField[] =>
  fields.flatMap((field) => [
    ...(field.type === 'ui' ? [field] : []),
    ...(fieldHasSubFields(field) ? getUiFields(field.fields) : []),
  ])

const TASKS = [
  'subscriptionSendIssue',
  'subscriptionCollectDigests',
  'subscriptionScheduleIssue',
  'subscriptionDeleteUnconfirmed',
]

const findTask = (config: Config, slug: string) =>
  config.jobs?.tasks?.find((task) => task.slug === slug) as
    | TaskConfig
    | undefined

describe('subscriptionPlugin({ disabled: true })', () => {
  it('adds the same collections, fields and translations as when enabled', async () => {
    const on = await build()
    const off = await build(true)
    expect(getSchema(off.config)).toEqual(getSchema(on.config))
    expect(off.config.i18n).toEqual(on.config.i18n)
    const posts = getSchema(off.config).collections.find(
      ([slug]) => slug === 'posts',
    )
    expect(posts?.[1]).toContain('newsletter.firstPublishedAt: date')
    expect(getSchema(off.config).collections.map(([slug]) => slug)).toEqual(
      expect.arrayContaining(['issues', 'subscribers', 'suppressions']),
    )
  })

  it("leaves Payload's own tables as they are, the jobs' task column too", async () => {
    const on = getSchema(await sanitized())
    const off = getSchema(await sanitized(true))
    expect(off).toEqual(on)
    // The tasks are the values of the jobs collection's task column.
    const jobs = on.collections.find(([slug]) => slug === 'payload-jobs')
    for (const task of TASKS) expect(JSON.stringify(jobs)).toContain(task)
  })

  it('keeps every task, and schedules only the cleanup of personal data', async () => {
    const { config } = await build(true)
    expect(config.jobs?.tasks?.map(({ slug }) => slug)).toEqual(TASKS)
    expect(
      config.jobs?.tasks?.map(({ schedule, slug }) => [slug, schedule]),
    ).toEqual([
      ['subscriptionSendIssue', undefined],
      ['subscriptionCollectDigests', undefined],
      ['subscriptionScheduleIssue', undefined],
      // The rows stay, so unconfirmed addresses are still deleted.
      [
        'subscriptionDeleteUnconfirmed',
        [{ cron: '0 40 4 * * *', queue: 'default' }],
      ],
    ])
    const { config: enabled } = await build()
    expect(findTask(enabled, 'subscriptionCollectDigests')?.schedule).toEqual([
      { cron: '0 0 * * * *', queue: 'default' },
    ])
    expect(
      findTask(enabled, 'subscriptionDeleteUnconfirmed')?.schedule,
    ).toEqual([{ cron: '0 40 4 * * *', queue: 'default' }])
  })

  it('adds no endpoint but the consent ones, no start-up step, panel action or publish hook', async () => {
    const { before, config } = await build(true)
    expect(config.onInit).toBe(before.onInit)
    // Bounce and complaint reports are consent records: the webhook stays.
    expect(config.endpoints).toEqual([
      ...(before.endpoints ?? []),
      resendWebhookEndpoint,
    ])
    const routes = (slug: string) => {
      const endpoints = findCollection(config, slug)?.endpoints
      return (Array.isArray(endpoints) ? endpoints : []).map(
        ({ method, path }) => `${method.toUpperCase()} ${path}`,
      )
    }
    // An unsubscribe, the one-click POST and the link alike, still takes.
    expect(routes('subscribers')).toEqual([
      'POST /unsubscribe',
      'GET /unsubscribe',
    ])
    for (const slug of ['issues', 'subscribers', 'suppressions']) {
      const own = findCollection(config, slug)
      if (slug !== 'subscribers')
        expect([slug, routes(slug)]).toEqual([slug, []])
      for (const field of getUiFields(own?.fields ?? [])) {
        expect([field.name, field.admin?.disabled]).toEqual([field.name, true])
      }
    }
    const posts = findCollection(config, 'posts')
    // Publishing stamps nothing and records no issue.
    expect(posts?.hooks?.beforeChange ?? []).toEqual(
      before.hooks.posts?.beforeChange ?? [],
    )
    expect(posts?.hooks?.afterChange).toHaveLength(
      (before.hooks.posts?.afterChange?.length ?? 0) + 1,
    )
    const status = getUiFields(posts?.fields ?? [])
    expect(status.map(({ name }) => name)).toEqual(['status'])
    expect(status[0]?.admin?.disabled).toBe(true)
    // Only the options stay on `custom`, which the collections' access reads.
    expect(Object.keys(config.custom ?? {})).toEqual([
      ...Object.keys(before.custom),
      'pravaha.subscription',
    ])
    expect(getSubscriptionOptions(config).disabled).toBe(true)
  })

  it('keeps what guards its own rows and what an email-only post means', async () => {
    const { before, config } = await build(true)
    // A tag with subscribers is not deleted; an erased account's rows go.
    expect(findCollection(config, 'tags')?.hooks?.beforeDelete).toHaveLength(1)
    expect(findCollection(config, 'users')?.hooks?.beforeChange).toEqual([
      suppressMailOnAccountChange,
    ])
    // An email-only post stays off the site, and out of the search.
    expect(findCollection(config, 'posts')?.access?.read).not.toBe(
      before.access.posts,
    )
  })

  it('adds them all when false or left out', async () => {
    for (const disabled of [false, undefined]) {
      const { before, config } = await build(disabled)
      expect(config.onInit).not.toBe(before.onInit)
      expect(config.endpoints?.length).toBeGreaterThan(
        before.endpoints?.length ?? 0,
      )
      for (const slug of ['issues', 'subscribers']) {
        expect(findCollection(config, slug)?.endpoints).not.toEqual([])
      }
      const posts = findCollection(config, 'posts')
      expect(posts?.hooks?.beforeChange).toHaveLength(1)
      expect(posts?.hooks?.afterChange).toHaveLength(2)
      for (const field of getUiFields(posts?.fields ?? [])) {
        // Payload's sanitizing, run above on the same field, may have set
        // `{ bulkEdit: true }`; only `true` hides the field everywhere.
        expect(field.admin?.disabled).not.toBe(true)
      }
      expect(getSubscriptionOptions(config).disabled).toBe(false)
    }
  })
})

/** A Payload that holds the given options and fails on any other call. */
const payloadWith = (
  disabled: boolean,
  calls: Record<string, ReturnType<typeof vi.fn>> = {},
) => {
  const refuse = (name: string) =>
    calls[name] ??
    vi.fn(() => {
      throw new Error(`${name} was called`)
    })
  return {
    config: {
      custom: {
        'pravaha.subscription': resolveSubscriptionOptions({
          access: ACCESS,
          collections: ['posts'],
          disabled,
        }),
      },
    },
    count: refuse('count'),
    create: refuse('create'),
    delete: refuse('delete'),
    find: refuse('find'),
    findByID: refuse('findByID'),
    findOne: refuse('findOne'),
    jobs: { queue: refuse('jobs.queue') },
    logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
    update: refuse('update'),
  } as unknown as Payload
}

const run = (task: TaskConfig, payload: Payload, input: unknown = {}) =>
  (task.handler as (args: unknown) => Promise<{ output: unknown }>)({
    input,
    req: { context: {}, payload },
  })

describe('the tasks of a disabled plugin', () => {
  it('fail a queued send, so staff can resume it once enabled again', async () => {
    const update = vi.fn(async () => ({}))
    const findOne = vi.fn(async () => ({
      id: '7',
      status: 'scheduled',
      tags: ['1'],
    }))
    const payload = payloadWith(true, { findOne, update })
    const options = getSubscriptionOptions(payload)
    const { output } = await run(
      sendIssueTask(options) as TaskConfig,
      payload,
      { issueId: '7' },
    )
    expect(output).toEqual({ attempted: 0, failed: 0, status: 'failed' })
    expect(update).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'issues',
        data: {
          lastError:
            'the subscription plugin is disabled; resume the issue once it is enabled',
          status: 'failed',
        },
        id: '7',
      }),
    )
  })

  it('make no digest, no issue and list no tag', async () => {
    const payload = payloadWith(true)
    const options = getSubscriptionOptions(payload)
    expect(
      (await run(collectDigestsTask(options) as TaskConfig, payload)).output,
    ).toEqual({ issued: 0 })
    await expect(
      scheduleIssue({ collection: 'posts', id: '1', payload }),
    ).resolves.toBeNull()
    // So a page that lists them shows no signup form.
    await expect(getSubscribableTags({ payload })).resolves.toEqual([])
  })

  it('still delete the addresses nobody confirmed', async () => {
    const pending = { id: 'a', subscriptions: [{ status: 'pending' }] }
    const find = vi
      .fn()
      .mockResolvedValueOnce({ docs: [pending] })
      .mockResolvedValue({ docs: [] })
    const remove = vi.fn(async () => ({ docs: [pending], errors: [] }))
    const payload = payloadWith(true, { delete: remove, find })
    expect(
      (await run(deleteUnconfirmedTask as TaskConfig, payload)).output,
    ).toEqual({ deleted: 1 })
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'subscribers',
        where: { id: { in: ['a'] } },
      }),
    )
  })
})
