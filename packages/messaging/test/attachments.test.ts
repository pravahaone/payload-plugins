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
import type { BasePayload, EmailAdapter } from 'payload'

import { sendEmailNow } from '../src/delivery/deliver'
import { resolveMessagingOptions } from '../src/options'
import { smtpDouble } from './smtp-double'

/**
 * The two attachments a booking mail carries, a calendar file and a PNG,
 * through Payload's Nodemailer and Resend adapters: each arrives as the
 * bytes it was made from, in either of the forms a caller hands over.
 */

const ICS =
  'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nSUMMARY:Open day\r\nEND:VCALENDAR\r\n'
// A PNG's signature and the start of its header chunk: bytes no text encoding keeps.
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0xff,
])

const message = (
  attachments: {
    content: string
    contentType: string
    encoding?: 'base64'
    filename: string
  }[],
) => ({
  attachments,
  subject: 'Your booking',
  text: 'See you there.',
  to: 'guest@real.tld',
})

/** The forms reaching messaging: text with no encoding, base64 with none, and base64 said so. */
const FORMS = {
  stated: [
    {
      content: Buffer.from(ICS).toString('base64'),
      contentType: 'text/calendar',
      encoding: 'base64' as const,
      filename: 'event.ics',
    },
    {
      content: PNG.toString('base64'),
      contentType: 'image/png',
      encoding: 'base64' as const,
      filename: 'ticket.png',
    },
  ],
  unstated: [
    { content: ICS, contentType: 'text/calendar', filename: 'event.ics' },
    {
      content: PNG.toString('base64'),
      contentType: 'image/png',
      filename: 'ticket.png',
    },
  ],
}

/** A Payload whose mail goes through `adapter`, with the plugin's options on its config. */
const payloadWith = (adapter: EmailAdapter): BasePayload => {
  const payload = {
    collections: {},
    config: {
      custom: { 'pravaha.messaging': resolveMessagingOptions({}) },
    },
    logger: { info: () => {}, warn: () => {} },
  } as unknown as BasePayload & { sendEmail: unknown }
  payload.sendEmail = adapter({ payload }).sendEmail
  return payload
}

/** One attachment's bytes, out of a raw MIME message. */
const getPart = (raw: string, filename: string): Buffer => {
  const start =
    raw.indexOf(`filename=${filename}`) === -1
      ? raw.indexOf(`filename="${filename}"`)
      : raw.indexOf(`filename=${filename}`)
  expect(start, filename).toBeGreaterThan(-1)
  const headerStart = raw.lastIndexOf('\r\n--', start)
  const bodyStart = raw.indexOf('\r\n\r\n', start) + 4
  const bodyEnd = raw.indexOf('\r\n--', bodyStart)
  const headers = raw.slice(headerStart, bodyStart)
  const body = raw.slice(bodyStart, bodyEnd)
  const encoding = /content-transfer-encoding:\s*([\w-]+)/i.exec(headers)?.[1]
  if (encoding?.toLowerCase() === 'base64') {
    return Buffer.from(body.replace(/\s/g, ''), 'base64')
  }
  if (encoding?.toLowerCase() === 'quoted-printable') {
    const bytes = body
      .replace(/=\r\n/g, '')
      .replace(/=([0-9A-F]{2})/gi, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      )
    return Buffer.from(bytes, 'latin1')
  }
  return Buffer.from(body)
}

describe('an attachment through the Nodemailer adapter', () => {
  let double: Awaited<ReturnType<typeof smtpDouble>>

  beforeAll(async () => {
    double = await smtpDouble()
  })

  afterAll(async () => {
    await double.close()
  })

  for (const [form, attachments] of Object.entries(FORMS)) {
    it(`arrives as its bytes, given with the encoding ${form}`, async () => {
      const payload = payloadWith(
        await nodemailerAdapter({
          defaultFromAddress: 'notices@site.example',
          defaultFromName: 'The Site',
          transportOptions: {
            host: '127.0.0.1',
            port: double.port,
            secure: false,
          },
        }),
      )
      const before = double.received.length
      await sendEmailNow(payload, message(attachments))
      const raw = double.received[before]!.data
      expect(getPart(raw, 'event.ics').toString()).toBe(ICS)
      expect(getPart(raw, 'ticket.png').equals(PNG)).toBe(true)
    })
  }
})

describe('an attachment through the Resend adapter', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  for (const [form, attachments] of Object.entries(FORMS)) {
    it(`reaches Resend as base64 of its bytes, given with the encoding ${form}`, async () => {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(
          new Response(JSON.stringify({ id: 'm1' }), { status: 200 }),
        )
      const payload = payloadWith(
        resendAdapter({
          apiKey: 're_test',
          defaultFromAddress: 'notices@site.example',
          defaultFromName: 'The Site',
        }),
      )
      await sendEmailNow(payload, message(attachments))
      const sent = JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body)) as {
        attachments: { content: string; filename: string }[]
      }
      const bytes = (filename: string) =>
        Buffer.from(
          sent.attachments.find((each) => each.filename === filename)!.content,
          'base64',
        )
      expect(bytes('event.ics').toString()).toBe(ICS)
      expect(bytes('ticket.png').equals(PNG)).toBe(true)
    })
  }
})
