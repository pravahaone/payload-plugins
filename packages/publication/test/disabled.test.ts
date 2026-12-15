import { describe, expect, it, vi } from 'vitest'

import type { Field, Payload, SanitizedConfig } from 'payload'
import {
  fieldAffectsData,
  fieldHasSubFields,
  fieldIsBlockType,
  optionIsObject,
  tabHasName,
} from 'payload/shared'

import type { ContentAccess } from '@pravahaone/payload-content'
import { getContentRegistry } from '@pravahaone/payload-content/registries'

import type { PublicationOptions } from '../src'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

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
 * The app of `dev/payload.config.ts`, cut to what shapes the schema, with
 * the plugin's queue and task from the same fresh modules: content's block
 * configs are changed in place by the first build, so a second build in the
 * same modules fails.
 */
const build = async (disabled?: boolean) => {
  vi.resetModules()
  const { postgresAdapter } = await import('@payloadcms/db-postgres')
  const { lexicalEditor } = await import('@payloadcms/richtext-lexical')
  const { buildConfig } = await import('payload')
  const { content, searchIndex } = await import('@pravahaone/payload-content')
  const { publicationPlugin } = await import('../src')
  const { queueEpubForPublication } = await import('../src/jobs/queue-epub')
  const { generateEpubTask } = await import('../src/jobs/generate-epub')
  const options: PublicationOptions = {
    access: {
      deletePublicationFiles: () => true,
      managePublicationFiles: () => true,
      managePublications: () => true,
      readRestrictedPublications: () => true,
    },
    disabled,
  }
  const config = await buildConfig({
    collections: [
      { slug: 'users', auth: true, fields: [] },
      { slug: 'media', fields: [{ name: 'alt', type: 'text' }], upload: true },
    ],
    db: postgresAdapter({
      pool: { connectionString: 'postgresql://localhost:5432/not-opened' },
    }),
    editor: lexicalEditor(),
    localization: { defaultLocale: 'en', locales: ['en', 'es'] },
    plugins: [
      ...content({ access: allowEverything, notify: { legal: () => [] } }),
      publicationPlugin(options),
      searchIndex,
    ],
    secret: 'test-only-secret',
  })
  return { config, generateEpubTask, queueEpubForPublication }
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

const PUBLISHED = {
  _status: 'published',
  id: 1,
  kind: 'periodical',
  provenance: 'authored',
  title: 'Spring Issue',
} as const

describe('publicationPlugin({ disabled: true })', () => {
  it('keeps the schema the plugin adds, the ePub task included', async () => {
    const on = (await build()).config
    const off = (await build(true)).config
    expect(getSchema(on)).toContain('collection:publications.kind text')
    expect(getSchema(off)).toEqual(getSchema(on))
    // The jobs' task column, an enum of every task slug, is compared too.
    expect(getSchema(on)).toContainEqual(
      expect.stringMatching(
        /^collection:payload-jobs\.taskSlug select .*publicationGenerateEpub/,
      ),
    )
  })

  it('adds no endpoint or start-up step, and keeps the read rules and links', async () => {
    const on = (await build()).config
    const off = (await build(true)).config
    expect(getRoutes(off)).toEqual(getRoutes(on))
    expect(getTasks(off)).toEqual(getTasks(on))
    expect(off.onInit).toBe(on.onInit)
    // The index still holds walled rows, and search and listings still link
    // under `basePath`, so the rule that reads the rows and the step that
    // points page links at the same addresses stay.
    const registry = getContentRegistry(off)
    expect(registry.searchAccess).toHaveLength(
      getContentRegistry(on).searchAccess.length,
    )
    expect(registry.readerLinks).toHaveLength(
      getContentRegistry(on).readerLinks.length,
    )
    expect(registry.readerLinks.map(({ name }) => name)).toContain(
      'resolvePublicationLinks',
    )
  })

  it('queues no ePub when a publication publishes', async () => {
    const queued = async (disabled?: boolean) => {
      const { config, queueEpubForPublication } = await build(disabled)
      const queue = vi.fn()
      await queueEpubForPublication(
        { config, jobs: { queue } } as unknown as Payload,
        PUBLISHED,
      )
      return queue.mock.calls.length
    }
    expect(await queued()).toBe(2)
    expect(await queued(true)).toBe(0)
  })

  it('generates nothing from a job queued while it was enabled', async () => {
    const { config, generateEpubTask } = await build(true)
    const payload = {
      config,
      create: vi.fn(async () => ({ id: 'file' })),
      db: { updateOne: vi.fn() },
      delete: vi.fn(),
      find: vi.fn(async () => ({ docs: [] })),
      findByID: vi.fn(async () => PUBLISHED),
      logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
    }
    const handler = generateEpubTask.handler as unknown as (args: {
      input: { locale: string; publicationId: string }
      req: { payload: typeof payload }
    }) => Promise<{ output: { fileId: null | string } }>
    const { output } = await handler({
      input: { locale: 'en', publicationId: '1' },
      req: { payload },
    })
    expect(payload.find).not.toHaveBeenCalled()
    expect(payload.create).not.toHaveBeenCalled()
    expect(output.fileId).toBeNull()
  })
})
