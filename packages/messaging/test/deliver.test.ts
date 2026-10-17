import { describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import { deliverEmail } from '../src/delivery/deliver'

describe('deliverEmail() in an app without the plugin', () => {
  it('sends at once and says so, once', async () => {
    const warn = vi.fn()
    const sendEmail = vi.fn()
    const payload = {
      config: { custom: {}, jobs: { tasks: [] } },
      logger: { info: vi.fn(), warn },
      sendEmail,
    } as unknown as BasePayload
    const message = {
      html: '<p>Hi</p>',
      subject: 'Hi',
      text: 'Hi',
      to: 'someone@real.tld',
    }
    await deliverEmail(payload, message)
    await deliverEmail(payload, message)
    expect(sendEmail).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toMatch(
      /messagingPlugin is not among the plugins/,
    )
  })
})
