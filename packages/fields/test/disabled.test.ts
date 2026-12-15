import { describe, expect, it, vi } from 'vitest'

import { buildConfig, type Config } from 'payload'

import { payloadFields } from '../src'
import { encryptedField } from '../src/encrypted'
import { hoursField } from '../src/hours'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const KEY = 'k'.repeat(32)

/**
 * An app with a collection and a global on the fields, three languages and
 * one string of its own.
 */
const app = (): Config =>
  ({
    collections: [
      {
        slug: 'branches',
        fields: [
          hoursField(),
          encryptedField({ name: 'note', type: 'text' }, { keys: () => [KEY] }),
        ],
      },
    ],
    globals: [{ slug: 'settings', fields: [hoursField()] }],
    i18n: {
      supportedLanguages: { de: {}, en: {}, es: {} },
      translations: { de: { 'payload-fields': { hours: 'Zeiten' } } },
    },
  }) as unknown as Config

const build = (disabled?: boolean): Config => payloadFields({ disabled })(app())

/**
 * The config as Payload sanitizes it, with the collections, globals and
 * commands Payload adds itself. No database is needed to build it.
 */
const sanitized = async (disabled?: boolean) =>
  (await buildConfig({
    ...app(),
    plugins: [payloadFields({ disabled })],
    secret: 'unused',
  })) as unknown as Config

/** Each slug with its fields written out, a function as its name. */
const getEntries = (list: readonly { fields: unknown; slug: string }[] = []) =>
  list.map(({ fields, slug }) => [
    slug,
    JSON.stringify(fields, (_, value) =>
      typeof value === 'function' ? 'function' : value,
    ),
  ])

/** The schema a config gives the database: slugs and their fields. */
const getSchema = (config: Config) => ({
  collections: getEntries(config.collections),
  globals: getEntries(config.globals),
})

describe('payloadFields({ disabled: true })', () => {
  it("leaves the app's collections, globals and fields as when enabled", () => {
    expect(getSchema(build(true))).toEqual(getSchema(build()))
    expect(getSchema(build(true))).toEqual(getSchema(app()))
  })

  it("leaves Payload's own collections and globals as when enabled", async () => {
    const enabled = await sanitized()
    const disabled = await sanitized(true)
    expect(getSchema(disabled)).toEqual(getSchema(enabled))
    expect(getSchema(disabled).collections.map(([slug]) => slug)).toContain(
      'payload-preferences',
    )
    // The plugin adds no task, so Payload adds no jobs collection.
    expect(
      getSchema(enabled).collections.some(([slug]) => slug === 'payload-jobs'),
    ).toBe(false)
    const commands = (config: Config) =>
      config.cli ? Object.keys(config.cli.commands ?? {}) : []
    expect(commands(enabled)).toContain('fields:reencrypt')
    expect(commands(disabled)).not.toContain('fields:reencrypt')
    expect(commands(disabled).length).toBeGreaterThan(0)
  })

  it('adds the same strings, which the fields’ labels read', () => {
    const enabled = build()
    const disabled = build(true)
    expect(disabled.i18n?.translations).toEqual(enabled.i18n?.translations)
    const merged = disabled.i18n?.translations as Record<
      string,
      { 'payload-fields': Record<string, string> }
    >
    expect(merged.es?.['payload-fields'].hours).toBe('Horario')
    expect(merged.de?.['payload-fields'].hours).toBe('Zeiten')
  })

  it('adds no command, and no endpoint, job or start-up step', () => {
    const { cli } = build()
    // The enabled build has the command, so the disabled one is a contrast.
    expect(cli ? cli.commands?.['fields:reencrypt'] : cli).toBeDefined()

    const disabled = build(true)
    expect(disabled.cli).toBeUndefined()
    expect(disabled.endpoints).toBeUndefined()
    expect(disabled.jobs).toBeUndefined()
    expect(disabled.onInit).toBeUndefined()
  })

  it("keeps the app's own commands, the same name among them", () => {
    const own = { description: 'mine' }
    const config = payloadFields({ disabled: true })({
      ...app(),
      cli: { commands: { 'fields:reencrypt': own, other: own } },
    } as unknown as Config)
    expect(config.cli).toEqual({
      commands: { 'fields:reencrypt': own, other: own },
    })
  })
})

describe('payloadFields()', () => {
  it("leaves Payload's CLI off where the app turned it off", () => {
    const config = payloadFields()({ ...app(), cli: false } as Config)
    expect(config.cli).toBe(false)
  })
})
