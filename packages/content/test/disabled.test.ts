import { describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  buildConfig,
  type CollectionAfterChangeHook,
  type CollectionConfig,
  type Config,
  type Field,
  type Plugin,
  type TaskConfig,
} from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

const delivered = vi.hoisted(() => [] as unknown[])

vi.mock('@pravahaone/payload-messaging/server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deliverEmail: async (_payload: unknown, message: unknown) => {
    delivered.push(message)
  },
}))

import { content, searchIndex, type ContentAccess } from '../src'
import { CONTENT_PERMISSIONS } from '../src/permissions'
import { registerListable, registerSearchable } from '../src/registries'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const CONTENT = { content, searchIndex }

const ACCESS = Object.fromEntries(
  Object.keys(CONTENT_PERMISSIONS).map((key) => [key, () => true]),
) as unknown as ContentAccess

/** A module of the app's own, whose collection content lists and indexes. */
const events: Plugin = (config) => {
  config.collections = [
    ...(config.collections ?? []),
    {
      slug: 'events',
      fields: [
        { name: 'title', type: 'text' },
        { name: 'slug', type: 'text' },
      ],
    },
  ]
  registerListable(config, [
    {
      collection: 'events',
      fields: { title: 'title' },
      href: (_locales, slug) => `/events/${slug}`,
      label: 'events.listing.group',
    },
  ])
  registerSearchable(config, [
    {
      collection: 'events',
      href: (_locales, slug) => `/events/${slug}`,
      label: 'events.search.group',
      priority: 1,
    },
  ])
  return config
}

const APP_COLLECTIONS = ['users', 'media', 'events']

/** The app's config before any plugin, as `buildConfig` receives it. */
const bare = (plugins: Plugin[]): Config =>
  ({
    collections: [
      { slug: 'users', auth: true, fields: [] },
      {
        slug: 'media',
        fields: [{ name: 'alt', type: 'text' }],
        upload: true,
      },
    ],
    plugins,
    secret: 'test',
  }) as unknown as Config

const getPlugins = (
  disabled?: boolean,
  { content, searchIndex } = CONTENT,
): Plugin[] => [
  ...content({
    access: ACCESS,
    legal: { policy: () => ({ features: new Map(), values: new Map() }) },
    notify: { legal: () => ['legal@example.com'] },
    ...(disabled === undefined ? {} : { disabled }),
  }),
  events,
  searchIndex,
]

/** Runs the plugins in `order`, as `buildConfig` does, before sanitizing. */
const build = async (disabled?: boolean): Promise<Config> => {
  const plugins = getPlugins(disabled)
  let config = bare(plugins)
  for (const plugin of [...plugins].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  )) {
    config = await plugin(config)
  }
  return config
}

/** What fields put in the database: each one's name, type, targets and values. */
const shape = (fields: readonly Field[]): unknown[] =>
  fields.map((field) => ({
    name:
      fieldAffectsData(field) || field.type === 'ui' ? field.name : undefined,
    type: field.type,
    hasMany: 'hasMany' in field ? field.hasMany : undefined,
    localized: 'localized' in field ? field.localized : undefined,
    relationTo: 'relationTo' in field ? field.relationTo : undefined,
    options:
      'options' in field && Array.isArray(field.options)
        ? field.options.map((option) =>
            typeof option === 'string' ? option : option.value,
          )
        : undefined,
    fields: fieldHasSubFields(field) ? shape(field.fields) : undefined,
    tabs:
      field.type === 'tabs'
        ? field.tabs.map((tab) => ({
            name: tabHasName(tab) ? tab.name : undefined,
            fields: shape(tab.fields),
          }))
        : undefined,
    blocks:
      field.type === 'blocks'
        ? field.blocks.map((block) =>
            typeof block === 'string' ? block : block.slug,
          )
        : undefined,
  }))

/**
 * The config as Payload sanitizes it, with the collections and globals
 * Payload adds itself (the jobs and their task column among them) and the
 * photos' sizes. The adapter connects only on init, which never runs.
 * Payload marks a block sanitized on the block itself, and the plugin's
 * blocks are module constants, so each build loads the plugin afresh.
 */
const sanitized = async (disabled?: boolean) => {
  vi.resetModules()
  const fresh = await import('../src')
  return (await buildConfig({
    ...bare(getPlugins(disabled, fresh)),
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/unused' },
    }),
    editor: lexicalEditor(),
  })) as unknown as Config
}

/** The schema the plugins leave: collections, globals, blocks and sizes. */
const getSchema = (config: Config) => ({
  blocks: (config.blocks ?? []).map(({ fields, slug }) => ({
    fields: shape(fields),
    slug,
  })),
  collections: (config.collections ?? []).map((collection) => ({
    fields: shape(collection.fields),
    slug: collection.slug,
    upload: Boolean(collection.upload),
    versions: Boolean(collection.versions),
  })),
  globals: (config.globals ?? []).map(({ fields, slug }) => ({
    fields: shape(fields),
    slug,
  })),
  transformers: (config.upload?.transformers ?? []).map(({ slug }) => slug),
})

const hookCount = (collection: CollectionConfig | undefined): number =>
  Object.values(collection?.hooks ?? {}).reduce(
    (count, hooks) => count + (Array.isArray(hooks) ? hooks.length : 0),
    0,
  )

/** What runs: endpoints, start-up work and hooks on the app's collections. */
const getBehavior = (config: Config) => ({
  collectionEndpoints: (config.collections ?? []).flatMap((collection) =>
    Array.isArray(collection.endpoints)
      ? collection.endpoints.map(
          ({ method, path }) => `${collection.slug} ${method} ${path}`,
        )
      : [],
  ),
  endpoints: (config.endpoints ?? []).map(
    ({ method, path }) => `${method} ${path}`,
  ),
  hooksOnAppCollections: APP_COLLECTIONS.map((slug) =>
    hookCount(
      config.collections?.find((collection) => collection.slug === slug),
    ),
  ),
  onInit: Boolean(config.onInit),
})

const getTasks = (config: Config): TaskConfig[] =>
  (config.jobs?.tasks ?? []) as TaskConfig[]

/** Sends a new submission through the hooks of `form-submissions`. */
const submit = async (config: Config) => {
  delivered.length = 0
  const sent: unknown[] = []
  const collection = config.collections!.find(
    ({ slug }) => slug === 'form-submissions',
  )!
  const payload = {
    config,
    email: { defaultFromAddress: 'site@example.com' },
    findByID: async () => ({
      emails: [{ emailTo: 'staff@example.com', subject: 'A question' }],
      fields: [],
      routes: [{ email: 'office@example.com' }],
    }),
    logger: { error: () => {}, info: () => {}, warn: () => {} },
    sendEmail: async (message: unknown) => {
      sent.push(message)
    },
  }
  const data = { form: 1, submissionData: [] }
  for (const hook of (collection.hooks?.afterChange ??
    []) as CollectionAfterChangeHook[]) {
    await hook({
      collection: collection as never,
      context: {},
      data,
      doc: { id: 2, ...data },
      operation: 'create',
      previousDoc: {},
      req: { context: {}, payload, payloadAPI: 'REST' } as never,
    })
  }
  return [...sent, ...delivered]
}

describe('content({ disabled })', () => {
  it('leaves the same collections, globals, fields and sizes', async () => {
    const on = getSchema(await build())
    const off = getSchema(await build(true))
    expect(off.collections.map(({ slug }) => slug)).toContain('pages')
    expect(off).toEqual(on)
  })

  it('leaves Payload’s own tables as they are, the jobs’ task column too', async () => {
    const on = getSchema(await sanitized())
    const off = getSchema(await sanitized(true))
    expect(off).toEqual(on)
    const jobs = JSON.stringify(
      on.collections.find(({ slug }) => slug === 'payload-jobs'),
    )
    expect(jobs).toContain('contentDeleteExpiredSubmissions')
    expect(jobs).toContain('contentRefreshLegalDocuments')
    expect(jobs).toContain('contentSyncIndexedNames')
  })

  it('keeps its tasks; only the submission cleanup still works', async () => {
    const config = await build(true)
    expect(getTasks(config).map(({ slug }) => slug)).toEqual(
      getTasks(await build()).map(({ slug }) => slug),
    )
    const nothing = () => {
      throw new Error('a disabled task read or wrote')
    }
    const payload = { config, count: nothing, find: nothing, update: nothing }
    for (const task of getTasks(config)) {
      const handler = task.handler as (args: unknown) => Promise<{
        output: Record<string, number>
      }>
      const run = () => handler({ input: {}, job: {}, req: { payload } })
      if (task.slug === 'contentDeleteExpiredSubmissions') {
        // Personal data: submissions past their form's keeping still go.
        await expect(run()).rejects.toThrow('a disabled task read or wrote')
        continue
      }
      const { output } = await run()
      expect([task.slug, output]).toEqual([
        task.slug,
        Object.fromEntries(Object.keys(output).map((key) => [key, 0])),
      ])
    }
  })

  it('adds no endpoint, start-up work or hook on the app’s collections', async () => {
    const baseline = getBehavior(bare([]))
    expect(getBehavior(await build(true))).toEqual(baseline)
  })

  it('adds them when off, which is the default', async () => {
    const baseline = getBehavior(bare([]))
    for (const config of [await build(), await build(false)]) {
      const behavior = getBehavior(config)
      expect(behavior.endpoints).toEqual(
        expect.arrayContaining([
          'get /quick-search',
          'post /plugin-seo/generate-title',
        ]),
      )
      expect(behavior.collectionEndpoints).toEqual(
        expect.arrayContaining(['legal-documents get /policy-check']),
      )
      expect(behavior.onInit).toBe(true)
      expect(behavior.hooksOnAppCollections).not.toEqual(
        baseline.hooksOnAppCollections,
      )
    }
  })

  it('sends no mail for a form submission', async () => {
    expect(await submit(await build(true))).toEqual([])
    expect((await submit(await build())).length).toBeGreaterThan(0)
  })
})
