import { isolateObjectProperty, type Endpoint } from 'payload'

import { runTaskAfterResponse } from '@pravahaone/payload-messaging/server'
import {
  readJsonBody,
  getDefaultLocale,
  isSiteLocale,
  createRefusalError,
  requireUser,
} from '@pravahaone/shared/payload'

import { getSubscriptionOptions } from '../../options'
import { subscribeAddress } from '../subscribe-address'

type SubscribeBody = {
  email?: unknown
  locale?: unknown
  name?: unknown
  source?: unknown
  tags?: unknown
}

/**
 * The `POST /api/subscribers/subscribe` endpoint, which checks the captcha
 * and then starts a double opt-in after the answer is sent
 * (`subscribeAddress`), creating a subscriber where there is none, never an
 * account. Every outcome but a failed captcha, or a visitor where the options
 * set `requireAccount`, answers the same `200` at the same speed, so the
 * endpoint never tells whether an address is on the list. Without the
 * messaging plugin's `mail.afterResponse`, the work runs first.
 */
export const subscribeEndpoint: Endpoint = {
  method: 'post',
  path: '/subscribe',
  handler: async (req) => {
    const { payload } = req
    if (getSubscriptionOptions(payload).requireAccount) {
      requireUser(req, 'subscription.refusals.signInRequired')
    }
    const body = await readJsonBody<SubscribeBody>(req)

    // Lowercased and trimmed before any lookup: two spellings of one
    // address would make a second subscriber who receives every mailing
    // twice, and a suppression lookup could miss one that exists.
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''

    // At most 100: a bound on how long a list one request may send.
    const tagSlugs = Array.isArray(body.tags)
      ? body.tags
          .filter((slug): slug is string => typeof slug === 'string')
          .slice(0, 100)
      : []

    const locale = isSiteLocale(payload, body.locale)
      ? body.locale
      : getDefaultLocale(payload)
    const name =
      typeof body.name === 'string' ? body.name.trim().slice(0, 200) : undefined
    const source =
      typeof body.source === 'string' ? body.source.slice(0, 200) : 'website'

    // Generic 200 even for a malformed request: a validation error that
    // fires only for real addresses is itself a signal.
    const ok = () => Response.json({ ok: true })

    // The one outcome from here that is not a 200: a captcha verdict is about
    // the caller's session, not the address, and a silent failure would leave
    // someone waiting for mail never requested.
    const captcha: { ok: boolean; reason?: string } =
      (await getSubscriptionOptions(payload).captcha.verify?.(
        req.headers.get('x-captcha-response'),
        'subscribe',
      )) ?? {
        ok: true,
      }

    if (!captcha.ok) {
      payload.logger.warn({
        msg: 'Newsletter subscribe rejected by captcha',
        reason: captcha.reason,
      })

      throw createRefusalError(
        403,
        'subscription.refusals.captchaFailed',
        'Verification failed. Please complete the challenge and try again.',
      )
    }

    if (!email || !email.includes('@') || tagSlugs.length === 0) return ok()

    // The rest runs after the answer: what it does differs by address, so
    // its time would tell who is on the list.
    await runTaskAfterResponse(
      payload,
      () =>
        subscribeAddress(
          { email, locale, name, source, tags: tagSlugs },
          isolateObjectProperty(req, 'context'),
        ),
      'subscription: a subscribe request failed',
    )

    return ok()
  },
}
