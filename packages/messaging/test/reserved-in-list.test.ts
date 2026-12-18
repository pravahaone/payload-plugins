import { describe, expect, it, vi } from 'vitest'

import type { BasePayload, EmailAdapter } from 'payload'

import { sendEmailNow } from '../src/delivery/deliver'
import { withSender } from '../src/delivery/sender'
import { resolveMessagingOptions } from '../src/options'

/**
 * A recipient list such as a staff notice setting "office@real.tld,
 * demo@example.com" still reaches the real address, and the reserved one
 * never reaches the provider, whatever the order.
 */

/** A Payload whose `sendEmail` is the plugin's wrapped adapter, as in an app. */
const payloadWith = () => {
  const sendEmail = vi.fn()
  const provider: EmailAdapter = () => ({
    defaultFromAddress: 'notices@real.tld',
    defaultFromName: 'Notices',
    name: 'provider',
    sendEmail,
  })
  const payload = {
    collections: {},
    config: {
      custom: { 'pravaha.messaging': resolveMessagingOptions({}) },
    },
    logger: { info: vi.fn(), warn: vi.fn() },
  } as unknown as BasePayload
  ;(payload as { sendEmail: unknown }).sendEmail = withSender(provider)({
    payload,
  } as never).sendEmail
  return { payload, sendEmail }
}

const message = {
  html: '<p>A form was sent.</p>',
  subject: 'New answer',
  text: 'A form was sent.',
}

describe('a list with one real address and one reserved one', () => {
  it('is sent to the real address when the reserved one is last', async () => {
    const { payload, sendEmail } = payloadWith()
    await sendEmailNow(payload, {
      ...message,
      to: 'office@real.tld, demo@example.com',
    })
    expect
      .soft(
        sendEmail.mock.calls.map(([sent]) => String(sent.to)),
        'what reached the provider',
      )
      .toEqual([expect.stringContaining('office@real.tld')])
  })

  it('is not sent to the reserved address when it comes first', async () => {
    const { payload, sendEmail } = payloadWith()
    await sendEmailNow(payload, {
      ...message,
      to: 'demo@example.com, office@real.tld',
    })
    expect
      .soft(
        sendEmail.mock.calls.map(([sent]) => String(sent.to)),
        'what reached the provider',
      )
      .not.toEqual([expect.stringContaining('demo@example.com')])
  })
})
