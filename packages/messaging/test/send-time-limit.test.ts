import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BasePayload, EmailAdapter } from 'payload'

import { sendEmailNow } from '../src/delivery/deliver'
import { withSender } from '../src/delivery/sender'
import { resolveMessagingOptions } from '../src/options'

/**
 * A mail provider that takes the connection and never answers must not hold
 * the caller: the send gives up after fifteen seconds, and a send that
 * answers in time is unchanged.
 */

/** A Payload whose adapter is `sendEmail`, with the plugin's options resolved. */
const payloadWith = (sendEmail: (message: unknown) => Promise<unknown>) =>
  ({
    collections: {},
    config: {
      custom: {
        'pravaha.messaging': resolveMessagingOptions({
          mail: { sender: { address: 'notices@real.tld', name: 'Site' } },
        }),
      },
    },
    logger: { info: vi.fn(), warn: vi.fn() },
    sendEmail,
  }) as unknown as BasePayload

const message = { subject: 'Your code', text: 'Code 482913.', to: 'a@real.tld' }

/** An adapter whose provider never answers. */
const silentAdapter: EmailAdapter = () => ({
  name: 'silent',
  defaultFromAddress: 'hello@real.tld',
  defaultFromName: 'Website',
  sendEmail: () => new Promise(() => {}),
})

/** Starts `send` and says how it settled, if it has. */
const watch = (send: Promise<unknown>) => {
  const outcome: { error?: unknown; settled: boolean } = { settled: false }
  send.then(
    () => {
      outcome.settled = true
    },
    (error: unknown) => {
      outcome.settled = true
      outcome.error = error
    },
  )
  return outcome
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('sendEmailNow with a provider that never answers', () => {
  it('gives up after fifteen seconds with an error', async () => {
    const payload = payloadWith(() => new Promise(() => {}))
    const outcome = watch(sendEmailNow(payload, message))
    await vi.advanceTimersByTimeAsync(14_999)
    expect(outcome.settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(outcome.settled).toBe(true)
    expect(String(outcome.error)).toMatch(/did not answer within 15 seconds/)
  })

  it('sends once when the provider answers in time, and leaves no timer behind', async () => {
    const sendEmail = vi.fn(async () => ({ id: 'm1' }))
    await sendEmailNow(payloadWith(sendEmail), message)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves no unhandled failure when the provider refuses after the limit', async () => {
    const payload = payloadWith(
      () =>
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('late refusal')), 20_000),
        ),
    )
    const outcome = watch(sendEmailNow(payload, message))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(String(outcome.error)).toMatch(/did not answer within 15 seconds/)
  })

  it('passes a refusal on as it came', async () => {
    const refused = new Error('the provider refused the message')
    const payload = payloadWith(async () => {
      throw refused
    })
    await expect(sendEmailNow(payload, message)).rejects.toBe(refused)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the adapter wrapped with the sender, with a provider that never answers', () => {
  it('gives up after fifteen seconds, for a message sent to it directly', async () => {
    const payload = payloadWith(() => new Promise(() => {}))
    const wrapped = withSender(silentAdapter)({ payload })
    const outcome = watch(wrapped.sendEmail(message))
    await vi.advanceTimersByTimeAsync(15_000)
    expect(outcome.settled).toBe(true)
    expect(String(outcome.error)).toMatch(/did not answer within 15 seconds/)
  })
})
