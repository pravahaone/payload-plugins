import { describe, expect, it, vi } from 'vitest'

import type {
  CollectionConfig,
  Config,
  Field,
  Payload,
  SanitizedConfig,
} from 'payload'
import {
  fieldAffectsData,
  fieldHasSubFields,
  fieldIsBlockType,
  optionIsObject,
  tabHasName,
} from 'payload/shared'

import { profilePlugin, type ProfileOptions } from '../src'
import { sendAuthMessage } from '../src/auth/auth-mail'
import { syncInverseRelationships } from '../src/users/hooks/sync-inverse-relationships'
import { payloadWith, testPermissions } from './options'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const SIBLING = { relatedUser: 'b', type: 'sibling' }

vi.mock('../src/auth/auth-mail', async (original) => ({
  ...(await original<typeof import('../src/auth/auth-mail')>()),
  sendAuthMessage: vi.fn(),
}))

const options = (disabled?: boolean): ProfileOptions => ({
  access: testPermissions,
  auth: { baseUrl: 'http://localhost:3000' },
  disabled,
  // So the claim tasks are added too.
  records: [{ collection: 'signups', email: 'email', link: 'user' }],
})

/** The config the plugin returns, before Payload sanitizes it. */
const build = async (disabled?: boolean): Promise<Config> =>
  profilePlugin(options(disabled))({
    db: { defaultIDType: 'text' },
  } as unknown as Config)

/**
 * The config as Payload sanitizes it, with the collections and globals
 * Payload adds itself, from fresh modules so the two builds share no
 * object. The adapter connects only on init, which never runs.
 */
const sanitized = async (disabled?: boolean): Promise<SanitizedConfig> => {
  vi.resetModules()
  const { postgresAdapter } = await import('@payloadcms/db-postgres')
  const { buildConfig } = await import('payload')
  const { profilePlugin: fresh } = await import('../src')
  return buildConfig({
    db: postgresAdapter({
      idType: 'uuidv7',
      pool: { connectionString: 'postgresql://localhost:5432/not-opened' },
    }),
    plugins: [fresh(options(disabled))],
    secret: 'test-only-secret',
  })
}

/**
 * Each field that holds data as a line: path, type, related collections,
 * options, blocks. A `ui` field holds none and is left out.
 */
const fieldLines = (fields: readonly Field[], at: string): string[] =>
  fields.flatMap((field): string[] => {
    if (field.type === 'ui') return []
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
      for (const block of field.blocks) {
        if (typeof block === 'string') continue
        inner.push(...fieldLines(block.fields, `${path}.${block.slug}`))
      }
    }
    return [parts.join(' '), ...inner]
  })

/** Every collection's and global's data fields, which the tables follow. */
const getSchema = (config: SanitizedConfig): string[] => [
  ...config.collections.flatMap(({ fields, slug }) =>
    fieldLines(fields, `collection:${slug}`),
  ),
  ...config.globals.flatMap(({ fields, slug }) =>
    fieldLines(fields, `global:${slug}`),
  ),
]

/** Every `ui` field's admin settings, by name, through rows and arrays. */
const getPanels = (fields: readonly Field[]): [string, unknown][] =>
  fields.flatMap((field): [string, unknown][] => [
    ...(field.type === 'ui'
      ? [[field.name, field.admin] as [string, unknown]]
      : []),
    ...(fieldHasSubFields(field) ? getPanels(field.fields) : []),
    ...(field.type === 'tabs'
      ? field.tabs.flatMap((tab) => getPanels(tab.fields))
      : []),
  ])

const collection = (config: Config, slug: string): CollectionConfig =>
  config.collections!.find((each) => each.slug === slug)!

describe('profilePlugin({ disabled: true })', () => {
  it('keeps the schema: the same collections, globals, fields and tasks', async () => {
    const on = await sanitized()
    const off = await sanitized(true)
    expect(getSchema(on)).toContain('collection:users.email email')
    expect(getSchema(off)).toEqual(getSchema(on))
    // The jobs' task column, an enum of every task slug, is compared too.
    expect(getSchema(on)).toContainEqual(
      expect.stringMatching(
        /^collection:payload-jobs\.taskSlug select .*profileClaimNewRecords/,
      ),
    )
    // Payload's password sign-in stays off, or it would add its columns.
    const users = off.collections.find(({ slug }) => slug === 'users')
    expect(users?.auth).toMatchObject({
      disableLocalStrategy: true,
    })
  })

  it('adds no endpoint, start-up step or panel view, and nobody signs in', async () => {
    const on = await build()
    const off = await build(true)
    // The enabled build has each, so the disabled one is a real contrast.
    expect(on.endpoints?.map(({ path }) => path)).toContain('/auth/:path*')
    expect(on.onInit).toBeTypeOf('function')
    expect(on.admin?.components?.views?.login).toBeDefined()
    expect(on.admin?.avatar).toBe('default')
    expect(collection(on, 'users').endpoints).not.toEqual([])
    expect(collection(on, 'user-merge-requests').endpoints).not.toEqual([])
    expect(
      (collection(on, 'users').auth as { strategies: unknown[] }).strategies,
    ).toHaveLength(1)

    expect(off.endpoints ?? []).toEqual([])
    expect(off.onInit).toBeUndefined()
    expect(off.admin?.components).toBeUndefined()
    expect(off.admin?.avatar).toBeUndefined()
    for (const { endpoints, slug } of off.collections ?? []) {
      expect([slug, endpoints ?? []]).toEqual([slug, []])
    }
    // Better Auth's session no longer signs anyone in.
    expect(
      (collection(off, 'users').auth as { strategies: unknown[] }).strategies,
    ).toEqual([])
  })

  it('turns off the panels that work through its endpoints', async () => {
    const off = await build(true)
    for (const { fields, slug } of off.collections ?? []) {
      for (const [name, admin] of getPanels(fields)) {
        expect([
          slug,
          name,
          (admin as { disabled?: boolean })?.disabled,
        ]).toEqual([slug, name, true])
      }
    }
    expect(getPanels(collection(off, 'users').fields).length).toBeGreaterThan(0)
  })

  it("keeps the data hooks on users, erasure's too, and drops what mails or queues", async () => {
    const on = await build()
    const off = await build(true)
    const names = (config: Config, slug: string) =>
      Object.fromEntries(
        Object.entries(collection(config, slug).hooks ?? {}).map(
          ([kind, hooks]) => [
            kind,
            (hooks ?? []).map((hook: { name: string }) => hook.name),
          ],
        ),
      )
    const enabled = names(on, 'users')
    expect(enabled.afterChange).toEqual(
      expect.arrayContaining([
        'sendPendingEmailChangeNotice',
        'queueRecordClaims',
      ]),
    )
    expect(enabled.afterMe).toHaveLength(2)
    expect(names(off, 'users')).toEqual({
      ...enabled,
      afterChange: (enabled.afterChange ?? []).filter(
        (name: string) =>
          name !== 'sendPendingEmailChangeNotice' &&
          name !== 'queueRecordClaims',
      ),
      afterMe: [],
    })
    // Erasure empties `relationships`; this hook removes the mirrors.
    expect(names(off, 'users').afterChange).toContain(
      'syncInverseRelationships',
    )
    expect(names(off, 'users').beforeDelete).toEqual([
      'assertErasedBeforeDelete',
      'assertNoUserDocuments',
      'deleteUserRows',
      // The auth adapter's own check of what still requires the user.
      'hook',
    ])
    expect(names(on, 'accounts').afterChange?.length).toBeGreaterThan(0)
    for (const slug of ['accounts', 'passkeys']) {
      const hooks = collection(off, slug).hooks ?? {}
      expect([slug, hooks.afterChange ?? [], hooks.beforeChange ?? []]).toEqual(
        [slug, [], []],
      )
    }
  })

  it('mails nobody when staff record a relationship', async () => {
    const update = vi.fn().mockResolvedValue({})
    const payload = {
      ...payloadWith({ disabled: true }),
      create: vi.fn().mockResolvedValue({}),
      findByID: vi.fn().mockResolvedValue({ email: 'b@example.com', id: 'b' }),
      update,
    }
    await syncInverseRelationships({
      context: {},
      data: { relationships: [SIBLING] },
      doc: { email: 'a@example.com', id: 'a', relationships: [SIBLING] },
      operation: 'update',
      previousDoc: { id: 'a', relationships: [] },
      req: { context: {}, payload },
    } as never)
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }))
    expect(sendAuthMessage).not.toHaveBeenCalled()
  })

  it('keeps every task; erasure and the purge run, the claims do nothing', async () => {
    const on = await build()
    const off = await build(true)
    const tasks = (config: Config) => config.jobs?.tasks ?? []
    expect(tasks(off).map(({ slug }) => slug)).toEqual(
      tasks(on).map(({ slug }) => slug),
    )
    const bySlug = (config: Config, slug: string) =>
      tasks(config).find((task) => task.slug === slug)!
    for (const slug of ['profileEraseClosedAccounts', 'profileDeleteExpired']) {
      expect(bySlug(off, slug)).toBe(bySlug(on, slug))
      expect(bySlug(off, slug).schedule).toBeDefined()
    }
    expect(bySlug(on, 'profileClaimNewRecords').schedule).toBeDefined()
    // Nothing is touched: the Payload given has nothing to call.
    const req = { payload: {} as Payload }
    for (const slug of ['profileClaimRecords', 'profileClaimNewRecords']) {
      const task = bySlug(off, slug)
      expect([slug, task.schedule]).toEqual([slug, undefined])
      const handler = task.handler as (args: unknown) => unknown
      expect(
        await handler({ input: { addresses: [], user: 'a' }, req }),
      ).toEqual({ output: {} })
    }
  })
})
