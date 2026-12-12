import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { resendAdapter } from '@payloadcms/email-resend'
import type { BasePayload } from 'payload'

import { formatMailbox, withSender } from '../src/delivery/sender'
import { resolveMessagingOptions } from '../src/options'
import { smtpDouble } from './smtp-double'

/**
 * The site's name as the display name of the From line, through Payload's
 * Nodemailer and Resend adapters: a name with RFC 5322 specials (a comma, a
 * period, a quote) arrives as one quoted mailbox, and a name in another
 * script arrives whole.
 */

const ADDRESS = 'notices@example.com'

/** A Payload with the sender option resolved onto its config. */
const payloadWith = (name: string): BasePayload =>
  ({
    collections: {},
    config: {
      custom: {
        'pravaha.messaging': resolveMessagingOptions({
          mail: { sender: { address: ADDRESS, name } },
        }),
      },
    },
    logger: { info: () => {}, warn: () => {} },
  }) as unknown as BasePayload

const mail = { subject: 'Hello', text: 'A line.', to: 'someone@real.tld' }

let double: Awaited<ReturnType<typeof smtpDouble>>

beforeAll(async () => {
  double = await smtpDouble()
})

afterAll(async () => {
  await double.close()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('formatMailbox', () => {
  it('quotes a name with specials, escapes quotes and backslashes, and drops line breaks', () => {
    expect(formatMailbox('Example Organization', ADDRESS)).toBe(
      `Example Organization <${ADDRESS}>`,
    )
    expect(formatMailbox('Example: Organization', ADDRESS)).toBe(
      `"Example: Organization" <${ADDRESS}>`,
    )
    expect(formatMailbox('A \\ name', ADDRESS)).toBe(
      `"A \\\\ name" <${ADDRESS}>`,
    )
    expect(formatMailbox('Example\r\nBcc: x@real.tld', ADDRESS)).toBe(
      `"Example Bcc: x@real.tld" <${ADDRESS}>`,
    )
    expect(formatMailbox(' ', ADDRESS)).toBe(ADDRESS)
    expect(formatMailbox(undefined, ADDRESS)).toBe(ADDRESS)
  })
})

describe('the From line through the Resend adapter', () => {
  it.each([
    ['Example Organization, Inc.', `"Example Organization, Inc." <${ADDRESS}>`],
    ['A "quoted" name', `"A \\"quoted\\" name" <${ADDRESS}>`],
    ['Organización Ejemplo', `Organización Ejemplo <${ADDRESS}>`],
    ['Organización Ejemplo, S.A.', `"Organización Ejemplo, S.A." <${ADDRESS}>`],
    ['Example Organization', `Example Organization <${ADDRESS}>`],
  ])('carries %s as one mailbox', async (name, from) => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ id: 'm1' }), { status: 200 }),
      )
    const adapter = resendAdapter({
      apiKey: 're_test',
      defaultFromAddress: 'hello@example.com',
      defaultFromName: 'Website',
    })
    await withSender(adapter)({ payload: payloadWith(name) }).sendEmail(mail)
    const sent = JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body)) as {
      from: string
    }
    expect(sent.from).toBe(from)
  })
})

describe('the From line through the Nodemailer adapter', () => {
  it.each([
    [
      'Example Organization, Inc.',
      `From: "Example Organization, Inc." <${ADDRESS}>`,
    ],
    ['A "quoted" name', `From: "A \\"quoted\\" name" <${ADDRESS}>`],
    [
      'Organización Ejemplo',
      `From: =?UTF-8?Q?Organizaci=C3=B3n_Ejemplo?= <${ADDRESS}>`,
    ],
    [
      'Organización Ejemplo, S.A.',
      `From: =?UTF-8?Q?Organizaci=C3=B3n_Ejemplo=2C_S=2EA=2E?= <${ADDRESS}>`,
    ],
  ])('carries %s as one mailbox', async (name, header) => {
    const adapter = await nodemailerAdapter({
      defaultFromAddress: 'hello@example.com',
      defaultFromName: 'Website',
      transportOptions: { host: '127.0.0.1', port: double.port, secure: false },
    })
    const before = double.received.length
    await withSender(adapter)({ payload: payloadWith(name) }).sendEmail(mail)
    const received = double.received[before]!
    expect(received.from).toBe(`<${ADDRESS}>`)
    // Unfolded (RFC 5322 2.2.3): Nodemailer folds a long encoded name.
    const lines = received.data.replace(/\r\n(?=[ \t])/g, '').split('\r\n')
    expect(lines).toContain(header)
  })
})
