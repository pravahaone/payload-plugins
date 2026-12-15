import type Stripe from 'stripe'

import type {
  Config,
  Endpoint,
  Payload,
  PayloadRequest,
  SanitizedConfig,
} from 'payload'

import { getPayloadConfig } from '@pravahaone/shared/payload'

import type { StripeAdapter } from './adapter'
import { sanitizeError } from './client'

/** A function a plugin runs when Stripe reports an event it registered for. */
export type StripeWebhookHandler = (args: {
  event: Stripe.Event
  req: PayloadRequest
  stripe: Stripe
}) => Promise<void> | void

/** Handlers by Stripe event type, such as `checkout.session.completed`. */
export type StripeWebhookHandlers = Record<string, StripeWebhookHandler>

export type StripeWebhookRegistration = {
  handlers: StripeWebhookHandlers
  owner: string
}

/**
 * The path Stripe posts events to, under the app's API route (`/api`): one
 * route per app, which runs the handlers of every plugin.
 */
export const STRIPE_WEBHOOK_PATH = '/payment/webhooks/stripe'

const KEY = 'pravaha.payment.stripeWebhooks'

/**
 * Registers the Stripe events a plugin handles, under `owner`. The route
 * reads the registrations at request time, so a plugin registers from its
 * own plugin function in any order; two plugins may handle the same event,
 * and each handler runs. Kept on the config, never on a process global.
 */
export const registerStripeWebhooks = (
  config: Config,
  owner: string,
  handlers: StripeWebhookHandlers,
): Config => {
  const registrations = [...getStripeWebhooks(config), { handlers, owner }]
  config.custom = { ...config.custom, [KEY]: registrations }
  return config
}

/** Returns every registration of Stripe event handlers, in order. */
export const getStripeWebhooks = (
  source: Config | Payload | SanitizedConfig,
): readonly StripeWebhookRegistration[] =>
  (getPayloadConfig(source).custom?.[KEY] as
    | readonly StripeWebhookRegistration[]
    | undefined) ?? []

/**
 * The `POST /api/payment/webhooks/stripe` endpoint, which verifies the
 * signature with the adapter's secret, then runs every registered handler
 * for the event's type. A bad signature is a 400 and nothing runs.
 *
 * A handler that throws is logged with its owner, the others still run, and
 * the route answers 500, so Stripe retries the event rather than dropping
 * it; the retry runs only the handlers that have not yet succeeded for it.
 * Without a webhook secret it answers 500: a missing secret is the app's
 * fault, and Stripe's retries hold the events until it is fixed.
 */
export const createStripeWebhookEndpoint = (
  adapter: StripeAdapter,
): Endpoint => ({
  method: 'post',
  path: STRIPE_WEBHOOK_PATH,
  handler: async (req) => {
    const secret = adapter.webhookSecret
    if (!secret || !req.text) {
      req.payload.logger.error(
        secret
          ? 'Stripe webhook: the request carries no body to verify'
          : 'Stripe webhook: no webhook secret configured',
      )
      return Response.json({ received: false }, { status: 500 })
    }

    const stripe = adapter.client()
    const body = await req.text()
    const signature = req.headers.get('stripe-signature')
    if (!signature) return Response.json({ received: false }, { status: 400 })

    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(body, signature, secret)
    } catch (error) {
      // The message only: Stripe's error carries the raw body, with the
      // payer's name, email and address, and a logger copies all of it.
      req.payload.logger.error(
        `Stripe webhook: signature verification failed: ${(error as Error).message}`,
      )
      return Response.json({ received: false }, { status: 400 })
    }

    // The owners whose handlers succeeded on an earlier delivery that failed.
    const key = `payment:stripe-event:${event.id}`
    const earlier = await req.payload.kv.get<string[]>(key)
    const done = new Set(earlier ?? [])
    let failed = false
    for (const { handlers, owner } of getStripeWebhooks(req.payload)) {
      const handler = handlers[event.type]
      if (!handler || done.has(owner)) continue
      try {
        await handler({ event, req, stripe })
        done.add(owner)
      } catch (error) {
        failed = true
        req.payload.logger.error({
          ...sanitizeError(error),
          eventId: event.id,
          eventType: event.type,
          msg: `Stripe webhook: ${owner} handler failed`,
        })
      }
    }
    if (failed) {
      await req.payload.kv.set(key, [...done])
      return Response.json({ received: false }, { status: 500 })
    }
    if (earlier) await req.payload.kv.delete(key)
    return Response.json({ received: true })
  },
})
