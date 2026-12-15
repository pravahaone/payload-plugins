import Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Config, PayloadRequest } from 'payload'

import { registerStripeWebhooks, stripeAdapter } from '../src/stripe'
import { createStripeWebhookEndpoint } from '../src/stripe/webhooks'

const SECRET = 'whsec_test'

/** Payload's key-value store, as the route uses it, kept for one test. */
let kept: Map<string, unknown>
const kv = {
  delete: async (key: string) => void kept.delete(key),
  get: async (key: string) => kept.get(key) ?? null,
  set: async (key: string, value: unknown) => void kept.set(key, value),
}

/** A request the route can read, over a config that holds the registrations. */
const requestFor = (config: Config, body: string, signature?: string) =>
  ({
    headers: new Headers(signature ? { 'stripe-signature': signature } : {}),
    payload: { collections: {}, config, kv, logger: { error: vi.fn() } },
    text: async () => body,
  }) as unknown as PayloadRequest

const signed = (body: string) =>
  Stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET })

const event = JSON.stringify({
  id: 'evt_1',
  object: 'event',
  type: 'checkout.session.completed',
  data: { object: { id: 'cs_1' } },
})

/** The route on an adapter that verifies with `SECRET`. */
const route = createStripeWebhookEndpoint(
  stripeAdapter({ secretKey: 'sk_test_x', webhookSecret: SECRET }),
)

describe('the Stripe webhook route', () => {
  let config: Config

  beforeEach(() => {
    config = { collections: [] } as unknown as Config
    kept = new Map()
  })

  it('runs every registered handler for the event type', async () => {
    const donation = vi.fn()
    const store = vi.fn()
    registerStripeWebhooks(config, 'donation', {
      'checkout.session.completed': donation,
    })
    registerStripeWebhooks(config, 'store', {
      'checkout.session.completed': store,
      'invoice.paid': vi.fn(),
    })
    const response = await route.handler(
      requestFor(config, event, signed(event)),
    )
    expect(response.status).toBe(200)
    expect(donation).toHaveBeenCalledOnce()
    expect(store).toHaveBeenCalledOnce()
    expect(donation.mock.calls[0]![0].event.type).toBe(
      'checkout.session.completed',
    )
  })

  it('refuses a bad signature and runs nothing', async () => {
    const handler = vi.fn()
    registerStripeWebhooks(config, 'donation', {
      'checkout.session.completed': handler,
    })
    const request = requestFor(config, event, 't=1,v1=bad')
    const response = await route.handler(request)
    expect(response.status).toBe(400)
    expect(handler).not.toHaveBeenCalled()
    // A logger copies an error's own properties, and Stripe's carries the
    // body and its payer's details: nothing of the event reaches the log.
    const logged = (request.payload.logger.error as ReturnType<typeof vi.fn>)
      .mock.calls
    expect(
      JSON.stringify(logged, (_, value: unknown) =>
        value instanceof Error ? { ...value } : value,
      ),
    ).not.toContain('evt_1')
  })

  it('answers 500 when a handler fails, so Stripe retries', async () => {
    registerStripeWebhooks(config, 'donation', {
      'checkout.session.completed': () => {
        throw new Error('boom')
      },
    })
    const request = requestFor(config, event, signed(event))
    const response = await route.handler(request)
    expect(response.status).toBe(500)
    expect(
      (request.payload.logger.error as ReturnType<typeof vi.fn>).mock
        .calls[0]![0],
    ).toMatchObject({
      eventType: 'checkout.session.completed',
    })
  })

  it('runs the handlers after one that fails, and on the retry only those that failed', async () => {
    let fails = true
    const donation = vi.fn(() => {
      if (fails) throw new Error('boom')
    })
    const store = vi.fn()
    registerStripeWebhooks(config, 'donation', {
      'checkout.session.completed': donation,
    })
    registerStripeWebhooks(config, 'store', {
      'checkout.session.completed': store,
    })
    const first = await route.handler(requestFor(config, event, signed(event)))
    expect(first.status).toBe(500)
    expect(store).toHaveBeenCalledOnce()

    fails = false
    const retry = await route.handler(requestFor(config, event, signed(event)))
    expect(retry.status).toBe(200)
    expect(donation).toHaveBeenCalledTimes(2)
    expect(store).toHaveBeenCalledOnce()
  })

  it('logs a request without its body as that, not as a missing secret', async () => {
    const request = requestFor(config, event, signed(event))
    delete (request as { text?: unknown }).text
    const response = await route.handler(request)
    expect(response.status).toBe(500)
    expect(
      (request.payload.logger.error as ReturnType<typeof vi.fn>).mock
        .calls[0]![0],
    ).toMatch(/body/)
  })

  it('answers 500 and runs nothing without a webhook secret', async () => {
    const unverified = createStripeWebhookEndpoint(
      stripeAdapter({ secretKey: 'sk_test_x' }),
    )
    const handler = vi.fn()
    registerStripeWebhooks(config, 'donation', {
      'checkout.session.completed': handler,
    })
    const response = await unverified.handler(
      requestFor(config, event, signed(event)),
    )
    expect(response.status).toBe(500)
    expect(handler).not.toHaveBeenCalled()
  })
})
