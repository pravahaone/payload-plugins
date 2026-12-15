import { Webhook } from 'svix'

import type { Endpoint } from 'payload'

import { suppressAddress, unsubscribeAllForAddress } from '../lib/suppress'
import { getSubscriptionOptions } from '../options'

/** The route Resend posts to: `/api` + this path. */
export const RESEND_WEBHOOK_PATH = '/subscription/webhooks/resend'

/** Resend's documented event payload, narrowed to what is used. */
type ResendEvent = {
  created_at?: string
  data?: {
    /** `Permanent`, `Transient` or `Undetermined`, compared in lower case. */
    bounce?: { type?: string }
    email_id?: string
    subject?: string
    /**
     * On `email.suppressed`: why Resend kept the mail back, such as
     * `OnAccountSuppressionList`.
     */
    suppressed?: { type?: string }
    to?: string[]
  }
  type?: string
}

/**
 * The `POST /api/subscription/webhooks/resend` endpoint, which receives
 * Resend's delivery events: a hard bounce, a spam complaint or Resend's own
 * suppression adds the address to the do-not-mail list.
 *
 * The signature, checked with the `webhook.secret` option, covers the exact
 * bytes Resend sent, so the body is read with `req.text()` and parsed from the
 * same string; a parsed and re-serialized body would no longer match.
 */
export const resendWebhookEndpoint: Endpoint = {
  method: 'post',
  path: RESEND_WEBHOOK_PATH,
  handler: async (req) => {
    const { payload } = req
    const { secret } = getSubscriptionOptions(payload.config).webhook

    if (!secret || !req.text) {
      // 500, not 200: a missing secret is the app's fault, and Resend's
      // retries give time to set it before the events are lost.
      payload.logger.error('[resend-webhook] no webhook secret configured')

      return new Response('Webhook not configured', { status: 500 })
    }

    const body = await req.text()

    let event: ResendEvent

    try {
      // svix handles the versioned signature list, the timestamp tolerance
      // window that stops an old capture being replayed, and a constant-time
      // compare. `verify()` throws on failure and returns nothing; the body
      // is parsed afterwards from the same bytes.
      new Webhook(secret).verify(body, {
        'svix-id': req.headers.get('svix-id') ?? '',
        'svix-signature': req.headers.get('svix-signature') ?? '',
        'svix-timestamp': req.headers.get('svix-timestamp') ?? '',
      })
      event = JSON.parse(body) as ResendEvent
    } catch (error) {
      // 400 and no retry: an unverified payload will never verify. This is
      // also where a forged request lands.
      payload.logger.warn({
        err: error,
        msg: '[resend-webhook] signature verification failed',
      })

      return new Response('Invalid signature', { status: 400 })
    }

    // Verified, but still Resend's shape to change: a `to` that is not a
    // list of addresses is read as no recipient, not a throw.
    const to: unknown = event?.data?.to
    const recipients = Array.isArray(to)
      ? to.filter(
          (value): value is string => typeof value === 'string' && value !== '',
        )
      : []

    // Everything below returns 200: the event is verified, and any other
    // answer only makes Resend retry it.
    if (recipients.length === 0) return new Response('OK', { status: 200 })

    try {
      switch (event.type) {
        // A bounce Resend calls permanent or undetermined: the mailbox does
        // not take mail; a transient one (a full mailbox) is ignored. The
        // subscriptions stay, since the consent stands: removing the
        // suppression restores mail without a new opt-in.
        case 'email.bounced': {
          if (event.data?.bounce?.type?.toLowerCase() === 'transient') {
            payload.logger.info({
              msg: 'Transient bounce - not suppressing',
              emailId: event.data?.email_id,
            })
            break
          }
          for (const email of recipients) {
            await suppressAddress({
              email,
              note: `Bounce (${event.data?.bounce?.type ?? 'type not given'}) reported by Resend${event.created_at ? ` on ${event.created_at}` : ''}`,
              payload,
              reason: 'bounced',
              req,
            })
          }

          break
        }

        // Spam complaint: a decision by the person and the strongest sign of
        // withdrawn consent, so every subscription is unsubscribed too.
        case 'email.complained': {
          for (const email of recipients) {
            await suppressAddress({
              email,
              note: `Spam complaint reported by Resend${event.created_at ? ` on ${event.created_at}` : ''}`,
              payload,
              reason: 'complained',
              req,
            })

            await unsubscribeAllForAddress({ email, payload, req })
          }

          break
        }

        // Resend dropped the mail for an address on its own list (a bounce
        // or complaint it recorded, or one added by hand): it is added to the
        // plugin's list, as for a permanent bounce.
        case 'email.suppressed': {
          for (const email of recipients) {
            await suppressAddress({
              email,
              note: `On Resend's suppression list (${event.data?.suppressed?.type ?? 'type not given'})${event.created_at ? ` on ${event.created_at}` : ''}`,
              payload,
              reason: 'bounced',
              req,
            })
          }

          break
        }

        // A delivery Resend is still retrying: suppressing here would cut off
        // people whose inbox was briefly full.
        case 'email.delivery_delayed': {
          payload.logger.info({
            msg: 'Delivery delayed (soft bounce) - not suppressing',
            emailId: event.data?.email_id,
            recipients,
          })

          break
        }

        default:
          // Delivered, opened, clicked, sent: ignored rather than erroring,
          // so a new event type from the provider breaks nothing.
          break
      }
    } catch (error) {
      // Logged and swallowed with a 200: a 500 makes the provider retry the
      // same event, and a deterministic failure would retry the same error.
      payload.logger.error({
        err: error,
        msg: 'Resend webhook handling failed',
        type: event.type,
      })
    }

    return new Response('OK', { status: 200 })
  },
}
