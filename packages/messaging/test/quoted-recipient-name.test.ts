import { describe, expect, it, vi } from 'vitest'

import type { BasePayload, EmailAdapter } from 'payload'

import { withSender } from '../src/delivery/sender'
import { resolveMessagingOptions } from '../src/options'

/**
 * A message that reaches Payload's adapter directly (Payload's form builder
 * calls `payload.sendEmail` itself) is screened by `screenEmail`, which
 * splits `to` on commas. A quoted display name with a comma, `"Doe, John"
 * <john@real.tld>`, reaches the provider as one recipient.
 */

describe('a recipient whose quoted name holds a comma', () => {
  it('reaches the provider whole', async () => {
    const sendEmail = vi.fn()
    const provider: EmailAdapter = () => ({
      defaultFromAddress: 'notices@real.tld',
      defaultFromName: 'Notices',
      name: 'provider',
      sendEmail,
    })
    const payload = {
      collections: {},
      config: { custom: { 'pravaha.messaging': resolveMessagingOptions({}) } },
      logger: { info: vi.fn(), warn: vi.fn() },
    } as unknown as BasePayload
    const adapter = withSender(provider)({ payload } as never)
    await adapter.sendEmail({
      subject: 'A new form answer',
      text: 'Someone answered the form.',
      to: '"Doe, John" <john@real.tld>',
    })
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const to = sendEmail.mock.calls[0]![0].to as unknown
    const recipients = Array.isArray(to) ? to : [to]
    expect.soft(recipients, 'recipients handed to the provider').toHaveLength(1)
    expect
      .soft(JSON.stringify(recipients), 'the address and its name together')
      .toContain('Doe, John')
  })
})
