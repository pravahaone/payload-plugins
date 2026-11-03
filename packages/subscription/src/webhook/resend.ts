import { Webhook } from 'svix'

import type { Endpoint } from 'payload'

import { suppressAddress, unsubscribeAllForAddress } from '../lib/suppress'
import { subscriptionOptions } from '../options'

/** The route Resend posts to: `/api` + this path. */
export const RESEND_WEBHOOK_PATH = '/subscription/webhooks/resend'

/** Resend's documented event payload, narrowed to what is used. */
type ResendEvent = {
  created_at?: string
  data?: {
    /** `Permanent`, `Transient` or `Undetermined`; the casing is Resend's to change. */
    bounce?: { type?: string }
    email_id?: string
    subject?: string
    to?: string[]
  }
  type?: string
}

/**
 * Resend's delivery-event webhook, as a Payload endpoint the plugin
 * registers (the way the first-party payment plugins mount theirs): hard
 * bounces and spam complaints become suppressions, the two events that
 * destroy sender reputation when they go unrecorded.
 *
 * Signature verification needs the exact bytes the provider signed, so
 * the body is read with `req.text()` and parsed afterwards from the same
 * string; a parsed and re-serialized body would no longer match the HMAC.
 * The secret is the `webhook.secret` option, never the environment.
 */
export const resendWebhookEndpoint: Endpoint = {
  method: 'post',
  path: RESEND_WEBHOOK_PATH,
  handler: async (req) => {
    const { payload } = req
    const { secret } = subscriptionOptions(payload.config).webhook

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

    // Everything below returns 200: the event is verified, and a non-200
    // buys nothing but a retry storm.
    if (recipients.length === 0) return new Response('OK', { status: 200 })

    try {
      switch (event.type) {
        // A bounce Resend calls permanent or undetermined: the mailbox does
        // not take mail. A transient one (a full mailbox) blocks nothing.
        // The subscription rows are left alone, because a bounce is a fact
        // about the mailbox and the consent stands; an admin removing the
        // suppression restores service without the person re-consenting.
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

        // Spam complaint: a decision by the person and the strongest signal
        // of withdrawn consent, so the rows are marked unsubscribed too.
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
