import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import type { BasePayload } from 'payload'

import { withSender } from '../src/delivery/sender'
import { resolveMessagingOptions } from '../src/options'
import { smtpDouble } from './smtp-double'

/**
 * Payload's Nodemailer adapter as a site builds it, end to end against an
 * SMTP server the suite runs: the adapter verifies the transport at
 * creation and delivers, and the plugin's sender wrapper fills the
 * envelope in.
 */

let double: Awaited<ReturnType<typeof smtpDouble>>

beforeAll(async () => {
  double = await smtpDouble()
})

afterAll(async () => {
  await double.close()
})

/** A Payload with the plugin's options resolved onto its config, for the wrapper to read. */
const payloadWith = (sender: { address: string; name: string }): BasePayload =>
  ({
    collections: {},
    config: {
      custom: {
        'pravaha.messaging': resolveMessagingOptions({ mail: { sender } }),
      },
    },
    logger: { info: () => {}, warn: () => {} },
  }) as unknown as BasePayload

describe('the Nodemailer adapter, wrapped', () => {
  it('connects to the SMTP host it is given and delivers, the sender filled in', async () => {
    const adapter = await nodemailerAdapter({
      defaultFromAddress: 'hello@example.com',
      defaultFromName: 'Website',
      transportOptions: { host: '127.0.0.1', port: double.port, secure: false },
    })
    const payload = payloadWith({
      address: 'notices@site.example',
      name: 'The Site',
    })
    const wrapped = withSender(adapter)({ payload })
    expect(wrapped.name).toBe('nodemailer')

    await wrapped.sendEmail({
      subject: 'Hello',
      text: 'A line.',
      to: 'someone@real.tld',
    })

    expect(double.received).toHaveLength(1)
    const [mail] = double.received
    expect(mail!.from).toBe('<notices@site.example>')
    expect(mail!.to).toEqual(['<someone@real.tld>'])
    expect(mail!.data).toMatch(/^From: The Site <notices@site.example>$/m)
    expect(mail!.data).toMatch(/^To: someone@real.tld$/m)
    expect(mail!.data).toMatch(/^Subject: Hello$/m)
    expect(mail!.data).toContain('A line.')
  })
})
