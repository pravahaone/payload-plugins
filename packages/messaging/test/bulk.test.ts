import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import { resendBulk, type BatchMessage, type MessagingOptions } from '../src'
import { deliverBatch, hasBulkTransport } from '../src/delivery'
import { resolveMessagingOptions } from '../src/options'

afterEach(() => {
  vi.restoreAllMocks()
})

/** A Payload with the plugin's options resolved onto its config, and nothing else the delivery path reads. */
const payloadWith = (options: MessagingOptions): BasePayload =>
  ({
    collections: {},
    config: {
      custom: { 'pravaha.messaging': resolveMessagingOptions(options) },
    },
    logger: { info: () => {}, warn: () => {} },
  }) as unknown as BasePayload

const message = (to: string): BatchMessage => ({
  html: '<p>hi</p>',
  subject: 'Issue',
  text: 'hi',
  to,
  unsubscribeUrl: `https://site.example/api/subscribers/unsubscribe?token=t`,
})

const send = (payload: BasePayload, messages: BatchMessage[]) =>
  deliverBatch(payload, {
    from: 'Site <news@site.example>',
    idempotencyKey: 'mailing-1-from-1',
    listId: 'site.example',
    messages,
    replyTo: 'news@site.example',
  })

describe('deliverBatch', () => {
  it('has no transport without a bulk mailer or a sink, and refuses to send', async () => {
    const payload = payloadWith({})
    expect(hasBulkTransport(payload)).toBe(false)
    const result = await send(payload, [message('a@example.org')])
    expect(result.accepted).toEqual([])
    expect(result.error).toMatch(/no bulk mailer/)
  })

  it('delivers to the sink when that is the only transport', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mail-sink-'))
    const payload = payloadWith({ mail: { sink: dir } })
    expect(hasBulkTransport(payload)).toBe(true)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const result = await send(payload, [
      message('a@example.org'),
      message('b@real.example'),
    ])
    expect(result).toEqual({ accepted: ['a@example.org', 'b@real.example'] })
    expect(fetchSpy).not.toHaveBeenCalled()
    const files = readdirSync(dir)
    expect(files).toHaveLength(2)
    const sunk = files.map(
      (file) =>
        JSON.parse(readFileSync(join(dir, file), 'utf8')) as { to: string },
    )
    expect(sunk.map((record) => record.to).sort()).toEqual([
      'a@example.org',
      'b@real.example',
    ])
  })

  it('never hands a reserved domain to the provider, and counts it accepted', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: 'm1' }] }), {
        status: 200,
      }),
    )
    const result = await send(payload, [
      message('a@example.org'),
      message('b@site.test'),
      message('c@real.tld'),
    ])
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body)) as {
      to: string[]
    }[]
    expect(body.map((m) => m.to)).toEqual([['c@real.tld']])
    expect(result.accepted.sort()).toEqual([
      'a@example.org',
      'b@site.test',
      'c@real.tld',
    ])
  })

  it('refuses a chunk over the mailer’s maximum rather than truncating it', async () => {
    const payload = payloadWith({
      mail: {
        bulk: {
          batchMax: 1,
          name: 'tiny',
          sendBatch: async () => ({ accepted: [] }),
        },
      },
    })
    const result = await send(payload, [
      message('a@real.tld'),
      message('b@real.tld'),
    ])
    expect(result.error).toMatch(/exceeds the 1 maximum/)
  })
})

describe('resendBulk', () => {
  it('reports rate limiting as retryable and keeps the cursor with the caller', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('', { headers: { 'retry-after': '7' }, status: 429 }),
    )
    const result = await send(payload, [message('c@real.tld')])
    expect(result).toEqual({
      accepted: [],
      error: 'rate-limited',
      retryAfterSeconds: 7,
    })
  })

  it('retries a Resend 5xx on the same key, and leaves a 4xx failed', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('down', { status: 503 }),
    )
    expect(await send(payload, [message('c@real.tld')])).toMatchObject({
      retryAfterSeconds: 60,
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('bad', { status: 422 }),
    )
    expect(await send(payload, [message('c@real.tld')])).not.toHaveProperty(
      'retryAfterSeconds',
    )
  })

  it('sends the list headers and the idempotency key Resend documents', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: 'm1' }] }), {
        status: 200,
      }),
    )
    await send(payload, [message('c@real.tld')])
    const [url, init] = fetchSpy.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails/batch')
    const headers = init!.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer re_test')
    expect(headers['Idempotency-Key']).toBe('mailing-1-from-1')
    const [sent] = JSON.parse(String(init!.body)) as {
      headers: Record<string, string>
      reply_to: string
    }[]
    expect(sent!.reply_to).toBe('news@site.example')
    expect(sent!.headers['List-Id']).toBe('site.example')
    // The https link alone: a mailto one sends an email nobody reads.
    expect(sent!.headers['List-Unsubscribe']).toMatch(/^<https:[^>]+>$/)
    expect(sent!.headers['List-Unsubscribe-Post']).toBe(
      'List-Unsubscribe=One-Click',
    )
  })
})
