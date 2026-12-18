import { describe, expect, it, vi } from 'vitest'

import {
  buildConfig,
  type BasePayload,
  type Config,
  type EmailAdapter,
  type FlattenedField,
  type SanitizedConfig,
} from 'payload'

import { deliverEmail } from '../src/delivery/deliver'
import { getMessagingOptions } from '../src/options'
import { messagingPlugin } from '../src/plugin'

// Each test builds whole configs, which takes longer than vitest's five
// seconds while the workspace's suites run side by side.
vi.setConfig({ testTimeout: 60_000 })

const adapter: EmailAdapter = () => ({
  defaultFromAddress: 'info@example.com',
  defaultFromName: 'Payload',
  name: 'recording',
  sendEmail: async () => undefined,
})

// An app as far as the plugin and Payload's sanitizer read it; no database.
const build = (disabled: boolean): Promise<SanitizedConfig> =>
  buildConfig({
    collections: [{ slug: 'users', auth: true, fields: [] }],
    email: adapter,
    plugins: [
      messagingPlugin({ disabled, site: { name: 'Example Organization' } }),
    ],
    secret: 'test',
  } as unknown as Config)

/**
 * Every field by its path, with its type, or a select's values, through
 * groups, arrays, blocks' parents and tabs.
 */
const getNames = (fields: FlattenedField[], prefix = ''): string[] =>
  fields.flatMap((field) => [
    field.type === 'select'
      ? `${prefix}${field.name}: ${field.options
          .map((option) => (typeof option === 'string' ? option : option.value))
          .join('|')}`
      : `${prefix}${field.name}: ${field.type}`,
    ...('flattenedFields' in field
      ? getNames(field.flattenedFields, `${prefix}${field.name}.`)
      : []),
  ])

/** Each collection and global slug with its fields, and the task slugs. */
const getSchema = (config: SanitizedConfig) => {
  const taskSlug = config.collections
    .find(({ slug }) => slug === 'payload-jobs')
    ?.flattenedFields.find(({ name }) => name === 'taskSlug')
  return {
    collections: config.collections.map(({ flattenedFields, slug }) => ({
      fields: getNames(flattenedFields),
      slug,
    })),
    globals: config.globals.map(({ flattenedFields, slug }) => ({
      fields: getNames(flattenedFields),
      slug,
    })),
    taskSlugs: taskSlug?.type === 'select' ? taskSlug.options : undefined,
  }
}

describe('messagingPlugin({ disabled: true })', () => {
  it('leaves the schema as it is when enabled, the two tasks included', async () => {
    const on = await build(false)
    const off = await build(true)
    expect(getSchema(off)).toEqual(getSchema(on))
    // The log's task column is an enum of the same slugs.
    expect(
      getSchema(off)
        .collections.find(({ slug }) => slug === 'payload-jobs')
        ?.fields.find((field) => field.startsWith('log.taskSlug:')),
    ).toContain('messagingDeleteFailedMail')
    expect(getSchema(off).taskSlugs).toEqual(
      expect.arrayContaining([
        'messagingDeliverEmail',
        'messagingDeleteFailedMail',
      ]),
    )
  })

  it('adds no behavior: no onInit, no scheduled task, the email adapter as given', async () => {
    const on = await build(false)
    const off = await build(true)
    expect(on.onInit).toBeTypeOf('function')
    expect(off.onInit).toBeUndefined()
    expect(on.jobs.tasks?.some((task) => task.schedule)).toBe(true)
    expect(off.jobs.tasks?.some((task) => task.schedule)).toBe(false)
    expect(on.email).not.toBe(adapter)
    expect(off.email).toBe(adapter)
  })

  it("keeps a failed job's input out of the log", async () => {
    const off = await build(true)
    const { options } = off.logger as { options: { redact: { paths: [] } } }
    expect(options.redact.paths).toContain('job.input')
  })

  it('keeps its options for the mail other plugins render', async () => {
    const off = await build(true)
    expect(getMessagingOptions(off).site.name).toBe('Example Organization')
    expect(getMessagingOptions(off).disabled).toBe(true)
  })

  it('sends mail written inside a write at once rather than queueing it', async () => {
    const off = await build(true)
    const queue = vi.fn()
    const sendEmail = vi.fn()
    const warn = vi.fn()
    const payload = {
      config: off,
      jobs: { queue },
      logger: { info: vi.fn(), warn },
      sendEmail,
    } as unknown as BasePayload
    await deliverEmail(
      payload,
      { subject: 'Hi', text: 'Hi', to: 'someone@real.tld' },
      { req: { transactionID: 1 } as never },
    )
    expect(queue).not.toHaveBeenCalled()
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toMatch(/messagingPlugin is disabled/)
  })
})
