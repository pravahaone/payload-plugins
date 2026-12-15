import { describe, expect, it, vi } from 'vitest'

import type { Config, Field, Plugin, TaskConfig } from 'payload'
import { fieldAffectsData, fieldHasSubFields, tabHasName } from 'payload/shared'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

/**
 * The dev app's modules, loaded afresh: the content plugin's block configs
 * are changed in place by a build, so a second build in the same module
 * graph fails.
 */
const fresh = async () => {
  vi.resetModules()
  const [app, payload, plugin] = await Promise.all([
    import('../dev/app'),
    import('payload'),
    import('../src/plugin'),
  ])
  return {
    ...app,
    buildConfig: payload.buildConfig,
    slug: plugin.RESERVATION_PLUGIN_SLUG,
  }
}

/** The dev app as Payload sanitizes it; the adapter connects only on init. */
const sanitized = async (stays: boolean, disabled?: boolean) => {
  const { appConfig, appPlugins, buildConfig } = await fresh()
  return (await buildConfig(
    appConfig(appPlugins({ disabled, stays }).flat()),
  )) as unknown as Config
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

/**
 * The config the plugins before this one leave, as Payload runs them, and
 * what this plugin makes of it.
 */
const raw = async (stays: boolean, disabled?: boolean) => {
  const { appConfig, appPlugins, slug } = await fresh()
  const plugins = appPlugins({ disabled, stays }).flat()
  const sorted = [...plugins].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const at = sorted.findIndex((plugin) => plugin.slug === slug)
  let config = appConfig(plugins)
  for (const plugin of sorted.slice(0, at)) config = await plugin(config)
  const before = {
    custom: getCopy(config.custom),
    endpoints: [...(config.endpoints ?? [])],
    hooks: Object.fromEntries(
      (config.collections ?? []).map(({ hooks, slug: owner }) => [
        owner,
        Object.fromEntries(
          Object.entries(hooks ?? {}).map(([name, list]) => [
            name,
            [...(list as unknown[])],
          ]),
        ),
      ]),
    ),
    onInit: config.onInit,
    slugs: (config.collections ?? []).map(({ slug: owner }) => owner),
  }
  const plugin = sorted[at] as Plugin
  return { before, config: await plugin(config) }
}

/**
 * Every named field with its type, a select's values or a relationship's
 * target, by its path through groups, arrays, rows and tabs.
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
        : field.type === 'relationship' || field.type === 'upload'
          ? `${name}: ${field.type} ${String(field.relationTo)}`
          : `${name}: ${field.type}`
    if (field.type === 'tabs') {
      return field.tabs.flatMap((tab) =>
        getNames(tab.fields, tabHasName(tab) ? `${inner}${tab.name}.` : inner),
      )
    }
    if (field.type === 'blocks') {
      return [
        own,
        // A block the config lists once is named by its slug alone.
        ...field.blocks.flatMap((block) =>
          typeof block === 'string'
            ? [`${inner}${block}`]
            : getNames(block.fields, `${inner}${block.slug}.`),
        ),
      ]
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

const OWN = ['events', 'registrations', 'waiver-snapshots']
const STAYS = ['reservations', 'schedules', 'stay-rooms', 'stay-types']

const find = (config: Config, slug: string) =>
  config.collections?.find((collection) => collection.slug === slug)

describe.each([
  ['with stays', true],
  ['without stays', false],
])('reservationPlugin({ disabled: true }), %s', (_, stays) => {
  it('adds the same collections, globals, fields, tasks and panel strings', async () => {
    const enabled = await sanitized(stays)
    const disabled = await sanitized(stays, true)
    expect(getSchema(disabled)).toEqual(getSchema(enabled))
    expect(disabled.i18n?.translations).toEqual(enabled.i18n?.translations)
    // The tasks are values of the jobs' task column, and the scheduled one
    // adds its stats global.
    const taskSlugs = (config: Config) =>
      (config.jobs?.tasks as TaskConfig[] | undefined)?.map(
        ({ slug }) => slug,
      ) ?? []
    expect(taskSlugs(disabled)).toEqual(taskSlugs(enabled))
    expect(taskSlugs(enabled)).toContain('reservationClearGuestContact')
    const slugs = getSchema(enabled).collections.map(([slug]) => slug)
    expect(slugs).toEqual(
      expect.arrayContaining([...OWN, ...(stays ? STAYS : []), 'payload-jobs']),
    )
  })

  it('adds no start-up step, route, registration, panel or hook on the app’s collections', async () => {
    const { before, config } = await raw(stays, true)
    expect(config.onInit).toBe(before.onInit)
    expect(config.endpoints ?? []).toEqual(before.endpoints)
    // The payment plugin's registries (the Stripe events, refunds and the
    // inbox's targets) are as they were; only the options are kept.
    const { 'pravaha.reservation': options, ...custom } = config.custom ?? {}
    expect(options).toBeDefined()
    expect(custom).toEqual(before.custom)
    // The stays plugin's panel: no calendar, widget, view or settings.
    expect(config.admin?.custom?.reservationSlugs).toBeUndefined()
    expect(
      config.admin?.components?.views?.['reservation-availability'],
    ).toBeUndefined()
    expect(config.admin?.dashboard?.widgets ?? []).toEqual([])
    // The collections the app or other plugins own keep their hooks, but
    // for the clearing of an erased account's links, kept since its rows are.
    for (const slug of before.slugs) {
      const hooks = Object.fromEntries(
        Object.entries(find(config, slug)?.hooks ?? {}).map(([name, list]) => [
          name,
          [...(list as unknown[])],
        ]),
      )
      const added = hooks.beforeChange?.at(-1) as undefined | { name: string }
      const expected =
        slug === 'users'
          ? {
              ...before.hooks[slug],
              beforeChange: [
                ...(before.hooks[slug]?.beforeChange ?? []),
                added,
              ],
            }
          : before.hooks[slug]
      expect([slug, hooks]).toEqual([slug, expected])
      if (slug === 'users') expect(added?.name).toBe('clearLinksOnErasure')
    }
  })

  it('gives its own collections no route, panel or hook that acts after a write', async () => {
    const { config } = await raw(stays, true)
    for (const slug of [...OWN, ...(stays ? STAYS : [])]) {
      const collection = find(config, slug)
      expect([slug, collection?.endpoints ?? []]).toEqual([slug, []])
      expect([slug, collection?.admin?.components]).toEqual([slug, undefined])
      for (const field of collection?.fields ?? []) {
        if (field.type === 'ui') {
          expect([field.name, field.admin?.disabled]).toEqual([
            field.name,
            true,
          ])
        }
        if (fieldAffectsData(field)) {
          expect([field.name, field.admin?.components?.Field]).toEqual([
            field.name,
            undefined,
          ])
        }
      }
      // The two that write only the plugin's own rows stay.
      const after = [
        ...(collection?.hooks?.afterChange ?? []),
        ...(collection?.hooks?.afterDelete ?? []),
      ].map((hook) => hook.name)
      expect([slug, after]).toEqual([
        slug,
        slug === 'registrations'
          ? ['setRegistrationPublicId']
          : slug === 'stay-rooms'
            ? ['syncStayLocations']
            : [],
      ])
    }
  })

  it('keeps each task, which then does nothing but clear guests’ contact details', async () => {
    const { config } = await raw(stays, true)
    const tasks = (config.jobs?.tasks ?? []) as TaskConfig[]
    const own = tasks.filter(({ slug }) => slug.startsWith('reservation'))
    expect(own.length).toBeGreaterThan(0)
    // A request that answers nothing: a task that reads or writes throws.
    const req = new Proxy(
      {},
      {
        get: (_, name) => {
          throw new Error(`the task read req.${String(name)}`)
        },
      },
    )
    for (const task of own) {
      const handler = task.handler as (args: unknown) => unknown
      const run = Promise.resolve().then(() =>
        handler({ input: { id: '1' }, job: {}, req }),
      )
      // The retention task still does its work on the data that is kept.
      if (task.slug === 'reservationClearGuestContact') {
        await expect(run, task.slug).rejects.toThrow(
          'the task read req.payload',
        )
      } else {
        await expect(run, task.slug).resolves.toEqual({ output: {} })
      }
    }
  })

  it('adds all of it when false or left out', async () => {
    for (const disabled of [false, undefined]) {
      const { before, config } = await raw(stays, disabled)
      expect(config.onInit).not.toBe(before.onInit)
      const { 'pravaha.reservation': _options, ...custom } = config.custom ?? {}
      expect(custom).not.toEqual(before.custom)
      expect(find(config, 'registrations')?.endpoints).not.toEqual([])
      expect(
        find(config, 'events')?.hooks?.afterChange?.length,
      ).toBeGreaterThan(0)
      // The hooks on collections the plugin does not own.
      const names = (slug: string, kind: string) =>
        (
          ((find(config, slug)?.hooks as Record<string, unknown[]>)?.[kind] ??
            []) as { name: string }[]
        ).map((hook) => hook.name)
      expect(names('users', 'beforeChange')).toContain('clearLinksOnErasure')
      expect(names('locations', 'afterChange')).toContain(
        'queueSessionTimezoneSync',
      )
      if (stays) {
        expect(names('users', 'beforeDelete')).toContain(
          'assertNoUpcomingStays',
        )
        expect(config.endpoints?.length).toBeGreaterThan(
          before.endpoints.length,
        )
        expect(config.admin?.custom?.reservationSlugs).toBeDefined()
        expect(find(config, 'reservations')?.endpoints).not.toEqual([])
      }
    }
  })
})
