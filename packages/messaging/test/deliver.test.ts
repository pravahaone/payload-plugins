import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import { deliverEmail, sendEmailNow } from '../src/delivery/deliver'
import { deliverEmailTask } from '../src/jobs/deliver-email'
import { resolveMessagingOptions } from '../src/options'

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

describe('the queued mail job', () => {
  it('tries a refused message twelve times, over about seventeen hours, before giving it up', () => {
    const { attempts, backoff } = deliverEmailTask.retries as {
      attempts: number
      backoff: { delay: number; type: string }
    }
    expect(backoff.type).toBe('exponential')
    // Payload waits 2^n times the delay after the nth failed try, from 0.
    const waited = Array.from(
      { length: attempts },
      (_, tried) => 2 ** tried * backoff.delay,
    ).reduce((sum, wait) => sum + wait, 0)
    expect(attempts + 1).toBe(12)
    expect(waited / 3_600_000).toBeGreaterThan(16)
    expect(waited / 3_600_000).toBeLessThan(18)
  })
})

describe('a message to a reserved domain', () => {
  const payloadWith = (sink?: string) => {
    const info = vi.fn()
    const payload = {
      collections: {},
      config: {
        custom: {
          'pravaha.messaging': resolveMessagingOptions({ mail: { sink } }),
        },
      },
      logger: { info, warn: vi.fn() },
      sendEmail: vi.fn(),
    } as unknown as BasePayload
    return { info, payload }
  }
  const message = {
    subject: 'Your sign-in code',
    text: 'Your code is 482913.',
    to: 'someone@demo.test',
  }

  it('is logged by its subject alone, its text kept out of the logs', async () => {
    const { info, payload } = payloadWith()
    await sendEmailNow(payload, message)
    expect(payload.sendEmail).not.toHaveBeenCalled()
    expect(JSON.stringify(info.mock.calls)).toContain('Your sign-in code')
    expect(JSON.stringify(info.mock.calls)).not.toContain('482913')
  })

  it('is logged whole where the mail sink is set, as in development', async () => {
    const { info, payload } = payloadWith(
      mkdtempSync(join(tmpdir(), 'mail-sink-')),
    )
    await sendEmailNow(payload, message)
    expect(JSON.stringify(info.mock.calls)).toContain('482913')
  })
})
