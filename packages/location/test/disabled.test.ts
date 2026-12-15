import { describe, expect, it, vi } from 'vitest'

import type { Config, Field, Payload, SanitizedConfig } from 'payload'
import {
  fieldAffectsData,
  fieldHasSubFields,
  fieldIsBlockType,
  optionIsObject,
  tabHasName,
} from 'payload/shared'

import type { ContentAccess } from '@pravahaone/payload-content'

import { locationPlugin, type LocationOptions } from '../src'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const access: LocationOptions['access'] = {
  manageActivities: () => true,
  manageLegalEntities: () => true,
  manageLocations: () => true,
  updateTimezones: () => true,
}

const allowEverything = Object.fromEntries(
  [
    'manageAlbums',
    'manageHeaderAndFooter',
    'manageForms',
    'updateLegalDocuments',
    'managePages',
    'managePosts',
    'manageRedirects',
    'manageTags',
    'addPhotos',
    'publishContent',
    'manageLegalDocuments',
    'authorPosts',
    'reindexSearch',
  ].map((permission) => [permission, () => true]),
) as unknown as ContentAccess

/**
 * The app of `dev/payload.config.ts`, cut to what shapes the schema, from
 * fresh modules: content's block configs are changed in place by the first
 * build, so a second build in the same modules fails.
 */
const build = async (
  options: Partial<LocationOptions>,
): Promise<SanitizedConfig> => {
  vi.resetModules()
  const { postgresAdapter } = await import('@payloadcms/db-postgres')
  const { lexicalEditor } = await import('@payloadcms/richtext-lexical')
  const { buildConfig } = await import('payload')
  const { content, searchIndex } = await import('@pravahaone/payload-content')
  const { locationPlugin: fresh } = await import('../src')
  return buildConfig({
    collections: [
      { slug: 'users', auth: true, fields: [] },
      {
        slug: 'media',
        fields: [{ name: 'alt', type: 'text' }],
        upload: true,
      },
    ],
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/not-opened' },
    }),
    editor: lexicalEditor(),
    plugins: [
      ...content({ access: allowEverything, notify: { legal: () => [] } }),
      fresh({
        access,
        collections: ['pages', 'posts'],
        crypto: { encryptionKeys: ['test-only-field-encryption-key-00001'] },
        ...options,
      }),
      searchIndex,
    ],
    secret: 'test-only-secret',
  })
}

/** Each field as a line: path, type, related collections, options, blocks. */
const fieldLines = (fields: readonly Field[], at: string): string[] =>
  fields.flatMap((field): string[] => {
    const path = fieldAffectsData(field) ? `${at}.${field.name}` : at
    const parts = [path, field.type]
    if (field.type === 'relationship' || field.type === 'upload') {
      parts.push(String(field.relationTo))
    }
    if (field.type === 'select' || field.type === 'radio') {
      parts.push(
        field.options
          .map((option) => (optionIsObject(option) ? option.value : option))
          .join('|'),
      )
    }
    const inner: string[] = []
    if (fieldHasSubFields(field)) inner.push(...fieldLines(field.fields, path))
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const named = tabHasName(tab) ? `${path}.${tab.name}` : path
        inner.push(...fieldLines(tab.fields, named))
      }
    }
    if (fieldIsBlockType(field)) {
      // A slug names a block of the config's `blocks`, which are listed apart.
      parts.push(
        field.blocks
          .map((block) => (typeof block === 'string' ? block : block.slug))
          .join('|'),
      )
      for (const block of field.blocks) {
        if (typeof block === 'string') continue
        inner.push(...fieldLines(block.fields, `${path}.${block.slug}`))
      }
    }
    return [parts.join(' '), ...inner]
  })

/** Every collection's, global's and block's fields, which the tables follow. */
const getSchema = (config: SanitizedConfig): string[] => [
  ...config.collections.flatMap(({ fields, slug }) =>
    fieldLines(fields, `collection:${slug}`),
  ),
  ...config.globals.flatMap(({ fields, slug }) =>
    fieldLines(fields, `global:${slug}`),
  ),
  ...(config.blocks ?? []).flatMap(({ fields, slug }) =>
    fieldLines(fields, `block:${slug}`),
  ),
]

const collection = (config: SanitizedConfig, slug: string) =>
  config.collections.find((each) => each.slug === slug)!

/** Every endpoint, the app's and each collection's, by method and path. */
const getRoutes = (config: SanitizedConfig): string[] =>
  [
    ...(config.endpoints || []),
    ...config.collections.flatMap(({ endpoints }) => endpoints || []),
  ].map(({ method, path }) => `${method} ${path}`)

/** The slugs of the job queue's tasks and workflows. */
const getTasks = (config: SanitizedConfig): string[] => [
  ...(config.jobs.tasks ?? []).map(({ slug }) => slug),
  ...(config.jobs.workflows ?? []).map(({ slug }) => slug),
]

/** How many `beforeChange` hooks the locations collection has. */
const beforeChange = (config: SanitizedConfig) =>
  (collection(config, 'locations').hooks.beforeChange ?? []).length

/** The names of the `beforeValidate` hooks on a collection. */
const hookNames = (config: SanitizedConfig, slug: string) =>
  (collection(config, slug).hooks.beforeValidate ?? []).map(({ name }) => name)

describe.each(['module', 'tree'] as const)(
  '`disabled` with pages `%s`',
  (pages) => {
    it('keeps the schema the plugin adds', async () => {
      const on = await build({ pages })
      const off = await build({ disabled: true, pages })
      expect(getSchema(on)).toContain('collection:locations.name text')
      expect(getSchema(off)).toEqual(getSchema(on))
      // The jobs' task column, an enum of every task slug, is compared too.
      expect(getSchema(on)).toContainEqual(
        expect.stringMatching(/^collection:payload-jobs\.taskSlug select /),
      )
    })

    it('adds no endpoint, job, start-up work, preview or hook on pages', async () => {
      const on = await build({ pages })
      const off = await build({ disabled: true, pages })
      expect(hookNames(off, 'pages')).not.toContain(
        'assertLandingSlugMatchesLocation',
      )
      expect(collection(off, 'locations').admin.livePreview).toBeUndefined()
      expect(collection(off, 'locations').admin.preview).toBeUndefined()
      expect(getRoutes(off)).toEqual(getRoutes(on))
      expect(getTasks(off)).toEqual(getTasks(on))
      // In `tree` mode the enabled plugin adds one rule to its locations,
      // that a location keeps the slug of its landing page.
      expect(beforeChange(off)).toBe(
        beforeChange(on) - (pages === 'tree' ? 1 : 0),
      )
      if (pages === 'tree') {
        expect(hookNames(on, 'pages')).toContain(
          'assertLandingSlugMatchesLocation',
        )
      } else {
        expect(collection(on, 'locations').admin.livePreview).toBeDefined()
      }
    })
  },
)

describe('`disabled` at start-up', () => {
  const plugged = (disabled?: boolean, onInit?: Config['onInit']) =>
    locationPlugin({ access, disabled })({
      collections: [],
      globals: [],
      onInit,
    } as unknown as Config)

  it('leaves the app’s own `onInit` as it was, and warns of nothing', async () => {
    const own = vi.fn()
    const config = await plugged(true, own)
    expect(config.onInit).toBe(own)
    expect((await plugged(true)).onInit).toBeUndefined()
  })

  it('warns of a missing key when enabled', async () => {
    const warn = vi.fn()
    await (
      await plugged()
    ).onInit?.({
      db: {
        beginTransaction: async () => 1,
        rollbackTransaction: async () => undefined,
      },
      logger: { warn },
    } as unknown as Payload)
    expect(warn.mock.calls.flat().join(' ')).toMatch(/no crypto.encryptionKeys/)
  })
})

describe('a site’s own override of the locations collection', () => {
  it('keeps its preview and live preview over the module’s', async () => {
    const preview = () => '/site-preview'
    const breakpoints = [
      { height: 800, label: 'Phone', name: 'phone', width: 375 },
    ]
    const config = await build({
      overrides: {
        locations: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: {
            ...defaultCollection.admin,
            livePreview: { breakpoints },
            preview,
          },
        }),
      },
      pages: 'module',
    })
    const { admin } = collection(config, 'locations')
    expect(admin.preview).toBe(preview)
    expect(admin.livePreview?.breakpoints).toEqual(breakpoints)
    expect(admin.livePreview?.url).toBeTypeOf('function')
  })
})
