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

  it('retries a chunk Resend is still sending under its key, and moves on from one it already took', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    const conflict = (name: string) =>
      new Response(JSON.stringify({ message: name, name, statusCode: 409 }), {
        status: 409,
      })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      conflict('concurrent_idempotent_requests'),
    )
    expect(await send(payload, [message('c@real.tld')])).toMatchObject({
      accepted: [],
      retryAfterSeconds: expect.any(Number),
    })
    // The same key with another body: an earlier request under it was
    // taken, and the page has changed since.
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      conflict('invalid_idempotent_request'),
    )
    const taken = await send(payload, [message('c@real.tld')])
    expect(taken.error).toBeUndefined()
    expect(taken.accepted).toEqual(['c@real.tld'])
    expect(taken.warning).toMatch(/mailing-1-from-1/)
  })

  /**
   * Resend's batch endpoint as its SDK types describe it: in the default
   * `strict` mode one invalid email fails the whole request; with
   * `x-batch-validation: permissive` the valid ones are created, `data` lists
   * only those, and `errors` gives each refused one's request index.
   */
  const refusing =
    (bad: string) =>
    async (_url: unknown, init?: RequestInit): Promise<Response> => {
      const headers = init!.headers as Record<string, string>
      const sent = JSON.parse(String(init!.body)) as { to: string[] }[]
      const refused = sent.flatMap((mail, index) =>
        mail.to[0] === bad ? [index] : [],
      )
      if (
        refused.length > 0 &&
        headers['x-batch-validation'] !== 'permissive'
      ) {
        return new Response(
          JSON.stringify({
            message: 'Invalid `to` field.',
            name: 'validation_error',
            statusCode: 422,
          }),
          { status: 422 },
        )
      }
      return new Response(
        JSON.stringify({
          data: sent.flatMap((_, index) =>
            refused.includes(index) ? [] : [{ id: `m${index}` }],
          ),
          errors: refused.map((index) => ({
            index,
            message: 'Invalid `to` field.',
          })),
        }),
        { status: 200 },
      )
    }

  it('lets one address Resend refuses cost only itself, not the chunk', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(refusing('b@bad.tld'))
    const result = await send(payload, [
      message('a@real.tld'),
      message('b@bad.tld'),
      message('c@real.tld'),
    ])
    // One request for the chunk, so the pacing the caller keeps holds.
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(result.error).toBeUndefined()
    expect(result.accepted).toEqual(['a@real.tld', 'c@real.tld'])
    expect(result.warning).toMatch(/message 1: Invalid `to` field/)
  })

  it('names a refused message by the caller’s label, never by its address', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(refusing('b@bad.tld'))
    const labelled = (to: string, label: string): BatchMessage => ({
      ...message(to),
      label,
    })
    const some = await send(payload, [
      labelled('a@real.tld', 'subscriber 1'),
      labelled('b@bad.tld', 'subscriber 2'),
    ])
    expect(some.warning).not.toMatch(/b@bad\.tld/)
    expect(some.warning).toMatch(/subscriber 2: Invalid `to` field/)
    // Every message refused fails the chunk, and its error is logged too.
    const all = await send(payload, [
      labelled('b@bad.tld', 'subscriber 2'),
      labelled('b@bad.tld', 'subscriber 3'),
    ])
    expect(all.error).not.toMatch(/b@bad\.tld/)
    expect(all.error).toMatch(/subscriber 2: .*subscriber 3: /)
    // Unlabelled, a message is named by its place in the request.
    const unnamed = await send(payload, [
      message('a@real.tld'),
      message('b@bad.tld'),
    ])
    expect(unnamed.warning).not.toMatch(/b@bad\.tld/)
    expect(unnamed.warning).toMatch(/message 1: Invalid `to` field/)
  })

  it('takes an address Resend quotes back out of what the caller logs', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    const quoting = { ...message('B@Bad.tld'), label: 'subscriber 2' }
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [{ id: 'm0' }],
          errors: [{ index: 1, message: 'b@bad.tld is not a valid address.' }],
        }),
        { status: 200 },
      ),
    )
    const refused = await send(payload, [message('a@real.tld'), quoting])
    expect(refused.warning).not.toMatch(/@/)
    expect(refused.warning).toMatch(
      /subscriber 2: subscriber 2 is not a valid address/,
    )
    // A request refused whole: its body is logged too.
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Cannot send to b@bad.tld.' }), {
        status: 422,
      }),
    )
    const failed = await send(payload, [quoting])
    expect(failed.error).not.toMatch(/@/)
    expect(failed.error).toMatch(/Cannot send to subscriber 2/)
    // One address inside another: the longer is named whole, not in part.
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ message: 'Cannot send to joann@real.tld.' }),
        { status: 422 },
      ),
    )
    const nested = await send(payload, [
      { ...message('ann@real.tld'), label: 'subscriber 3' },
      { ...message('joann@real.tld'), label: 'subscriber 4' },
    ])
    expect(nested.error).toMatch(/Cannot send to subscriber 4\./)
  })

  it('accepts the whole chunk when Resend refuses none of it', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(refusing('b@bad.tld'))
    const result = await send(payload, [
      message('a@real.tld'),
      message('c@real.tld'),
    ])
    expect(result).toEqual({ accepted: ['a@real.tld', 'c@real.tld'] })
  })

  it('fails a chunk Resend refuses every message of, as a fault of the request', async () => {
    const payload = payloadWith({
      mail: { bulk: resendBulk({ apiKey: 're_test' }) },
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(refusing('b@bad.tld'))
    const result = await send(payload, [
      message('b@bad.tld'),
      message('b@bad.tld'),
    ])
    expect(result.accepted).toEqual([])
    expect(result.error).toMatch(
      /refused 2 of 2 messages: .*Invalid `to` field/,
    )
    expect(result).not.toHaveProperty('retryAfterSeconds')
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
    expect(headers['x-batch-validation']).toBe('permissive')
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
