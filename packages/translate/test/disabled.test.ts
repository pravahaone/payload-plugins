import { describe, expect, it, vi } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  type CollectionBeforeChangeHook,
  type Config,
  type Field,
  type TaskHandler,
} from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

import { fakeProvider } from '../dev/provider'
import { getTranslateOptions, translatePlugin } from '../src'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const appInit = async () => {}
const appHook: CollectionBeforeChangeHook = ({ data }) => data

/**
 * An app with a localized collection and global, its own start-up step and
 * hook, and no task of its own, so the jobs' tables come from the plugin's.
 */
const app = (): Config =>
  ({
    collections: [
      { slug: 'users', auth: true, fields: [] },
      {
        slug: 'notes',
        fields: [{ name: 'title', type: 'text', localized: true }],
        hooks: { beforeChange: [appHook] },
      },
    ],
    globals: [
      {
        slug: 'banner',
        fields: [{ name: 'message', type: 'text', localized: true }],
      },
    ],
    localization: { defaultLocale: 'en', locales: ['en', 'es'] },
    onInit: appInit,
  }) as unknown as Config

const getPlugin = (
  disabled?: boolean,
  provider: ReturnType<typeof fakeProvider> = fakeProvider(),
) =>
  translatePlugin({
    collections: { notes: { requiresPublished: true } },
    disabled,
    globals: { banner: {} },
    provider,
  })

/** The config the plugin returns, before Payload sanitizes it. */
const build = async (
  disabled?: boolean,
  provider?: ReturnType<typeof fakeProvider>,
): Promise<Config> => getPlugin(disabled, provider)(app())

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

/** Whether a field says `localized: true`. */
const getLocalized = (field: Field) =>
  'localized' in field && Boolean(field.localized)

/**
 * Every named field with its type and whether it is localized, or a
 * select's values, by its path through groups, arrays, rows and tabs.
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
        : `${name}: ${field.type}${getLocalized(field) ? ' localized' : ''}`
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

const findNotes = (config: Config) =>
  config.collections?.find(({ slug }) => slug === 'notes')
const findBanner = (config: Config) =>
  config.globals?.find(({ slug }) => slug === 'banner')

/** The hooks the bare app gives its collection and global. */
const getBare = (config: Config) => ({
  banner: findBanner(config)?.hooks,
  notes: findNotes(config)?.hooks,
})

/** Each `ui` field the plugin adds, with whether the admin panel hides it. */
const getPanels = (config: Config) =>
  [findNotes(config), findBanner(config)].flatMap((entity) =>
    (entity?.fields ?? []).flatMap((field) =>
      field.type === 'ui'
        ? [[entity?.slug, field.name, field.admin?.disabled ?? false]]
        : [],
    ),
  )

/** What the plugin adds that runs, as far as a config shows it. */
const getBehavior = (config: Config) => ({
  bannerHooks: findBanner(config)?.hooks,
  endpoints: (config.endpoints ?? []).map(
    ({ method, path }) => `${method} ${path}`,
  ),
  notesHooks: findNotes(config)?.hooks,
  onInit: config.onInit,
  panels: getPanels(config),
  provider: getTranslateOptions(config).provider,
})

/**
 * A request for the job on one note, whose every read and write throws, so
 * a handler that does anything fails.
 */
const jobRequestFor = (config: Config) => {
  const touch = vi.fn(async () => {
    throw new Error('the job read or wrote')
  })
  const payload = {
    collections: { notes: { config: findNotes(config) } },
    config: {
      localization: { defaultLocale: 'en', localeCodes: ['en', 'es'] },
    },
    findByID: touch,
    findGlobal: touch,
    globals: { config: config.globals ?? [] },
    update: touch,
    updateGlobal: touch,
  }
  return { req: { payload }, touch }
}

const findTranslateTask = (config: Config) => {
  const task = config.jobs?.tasks?.find(
    ({ slug }) => slug === 'translateContent',
  )
  return task?.handler as TaskHandler<'translateContent'> | undefined
}

const runJob = (config: Config, req: unknown) =>
  findTranslateTask(config)!({
    input: { id: '1', kind: 'collection', slug: 'notes' },
    req,
  } as unknown as Parameters<TaskHandler<'translateContent'>>[0])

describe('translatePlugin({ disabled: true })', () => {
  it('adds the same fields to the same collections and global as when enabled', async () => {
    const enabled = getSchema(await build())
    const disabled = getSchema(await build(true))
    expect(disabled).toEqual(enabled)
    expect(disabled.collections.find(([slug]) => slug === 'notes')).toEqual([
      'notes',
      [
        'title: text localized',
        'sourceLocale: text',
        'sourceUpdatedAt: date',
        'localeUpdatedAt: date localized',
        'needsReviewNotice: ui',
        'refreshTranslation: ui',
      ],
    ])
  })

  it("leaves Payload's own tables as they are, the jobs' task column too", async () => {
    const enabled = getSchema((await sanitized()) as unknown as Config)
    const disabled = getSchema((await sanitized(true)) as unknown as Config)
    expect(disabled).toEqual(enabled)
    // The task's slug is a value of the jobs collection's task column; with
    // no task there is no jobs collection at all.
    expect(
      disabled.collections
        .find(([slug]) => slug === 'payload-jobs')?.[1]
        ?.find((field) => field.startsWith('taskSlug:')),
    ).toContain('translateContent')
  })

  it('adds no endpoint, start-up step or hook, and hides its panels', async () => {
    const bare = app()
    expect(getBehavior(await build(true))).toEqual({
      bannerHooks: getBare(bare).banner,
      endpoints: [],
      notesHooks: getBare(bare).notes,
      onInit: appInit,
      panels: [
        ['notes', 'needsReviewNotice', true],
        ['notes', 'refreshTranslation', true],
        ['banner', 'needsReviewNotice', true],
        ['banner', 'refreshTranslation', true],
      ],
      provider: undefined,
    })
  })

  it('adds each of them when enabled', async () => {
    for (const disabled of [undefined, false]) {
      const enabled = getBehavior(await build(disabled))
      expect(enabled.endpoints).toEqual(['post /translate/refresh'])
      expect(enabled.onInit).not.toBe(appInit)
      expect(enabled.notesHooks?.beforeChange).toHaveLength(2)
      expect(enabled.notesHooks?.afterChange).toHaveLength(1)
      expect(enabled.bannerHooks?.beforeChange).toHaveLength(1)
      expect(enabled.bannerHooks?.afterChange).toHaveLength(1)
      expect(enabled.panels.every(([, , hidden]) => hidden === false)).toBe(
        true,
      )
      expect(enabled.provider).toBeDefined()
    }
  })

  it('keeps the job, which then translates nothing and touches nothing', async () => {
    const provider = fakeProvider()
    const disabled = await build(true, provider)
    const { req, touch } = jobRequestFor(disabled)
    await expect(runJob(disabled, req)).resolves.toEqual({
      output: { translatedLocales: [] },
    })
    expect(touch).not.toHaveBeenCalled()
    expect(provider.requests).toBe(0)

    // The same request reaches the document when the plugin is enabled.
    const enabled = await build(false)
    await expect(runJob(enabled, jobRequestFor(enabled).req)).rejects.toThrow(
      'the job read or wrote',
    )
  })
})
