import type { Endpoint } from 'payload'

import {
  readJsonBody,
  defaultLocaleOf,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { hardSuppressionOf } from '../../lib/suppress'
import {
  confirmationExpiry,
  createToken,
  hashToken,
  withinResubscribeCooldown,
} from '../../lib/tokens'
import { subscriptionOptions } from '../../options'
import { SUBSCRIBERS_SLUG } from '../../slugs'
import type { Subscriber } from '../../types'
import { findAccounts, mailLocale, stopsMail } from '../accounts'
import { flattenTag, sendConfirmationRequest } from '../confirmation-request'
import { subscribableTags } from '../fields'

type SubscribeBody = {
  email?: unknown
  locale?: unknown
  name?: unknown
  source?: unknown
  tags?: unknown
}

/**
 * `POST /api/subscribers/subscribe`: starts a double opt-in, creating the
 * subscriber if there is none, never an account.
 * Every outcome but a failed captcha answers the same 200, so the endpoint
 * never tells whether an address is on the list, and nothing is marked
 * `subscribed` here. The captcha is checked here, since the auth module's
 * covers `/api/auth/*` only; a per-address cooldown sends no second mail.
 */
export const subscribeEndpoint: Endpoint = {
  method: 'post',
  path: '/subscribe',
  handler: async (req) => {
    const { payload } = req
    const body = await readJsonBody<SubscribeBody>(req)

    // Lowercased and trimmed before any lookup: two spellings of one
    // address would make a second subscriber who receives every mailing
    // twice, and a suppression lookup could miss one that exists.
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''

    const tagSlugs = Array.isArray(body.tags)
      ? body.tags.filter((slug): slug is string => typeof slug === 'string')
      : []

    const locale = isSiteLocale(payload, body.locale)
      ? body.locale
      : defaultLocaleOf(payload)
    const name = typeof body.name === 'string' ? body.name.trim() : undefined
    const source =
      typeof body.source === 'string' ? body.source.slice(0, 200) : 'website'

    // Generic 200 even for a malformed request: a validation error that
    // fires only for real addresses is itself a signal.
    const ok = () => Response.json({ ok: true })

    // The one outcome that is not a 200: a captcha verdict is about the
    // caller's session, not the address, and a silent failure would leave
    // someone waiting for mail never requested.
    const captcha: { ok: boolean; reason?: string } =
      (await subscriptionOptions(payload).captcha.verify?.(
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

      return Response.json(
        { error: 'captcha', ok: false, reason: captcha.reason },
        { status: 403 },
      )
    }

    if (!email || !email.includes('@') || tagSlugs.length === 0) return ok()

    try {
      const tags = await subscribableTags({ payload, slugs: tagSlugs })

      if (tags.length === 0) return ok()

      // A hard suppression is not overridden by a form submission. A plain
      // `unsubscribed` is: someone opting in again has changed their mind
      // and is entitled to.
      if (await hardSuppressionOf({ email, payload, req })) return ok()

      const existing = await payload.findOne({
        collection: SUBSCRIBERS_SLUG,
        where: { email: { equals: email } },
        depth: 0,
        overrideAccess: true,
      })

      const now = new Date().toISOString()
      // The module's type, so a site with no generated types gets its fallback.
      const subscriber = existing as null | Subscriber
      const accounts = await findAccounts(
        payload,
        [subscriber ?? { email }],
        req,
      )
      const confirmationToken = createToken()

      // An address whose account is restricted or memorialized is not
      // subscribed by a form; lifting either is a staff act. Same 200, or
      // the answer would tell who is a child.
      if (accounts.some(stopsMail)) return ok()

      // Within the cooldown of the latest request: same 200, no write, no
      // mail. Read from the existing rows, so a first request always passes.
      if (withinResubscribeCooldown(subscriber?.subscriptions)) return ok()

      // What the person was shown: the privacy notice's version and the
      // page's language, kept with each row this request opens.
      const shown = {
        locale,
        noticeVersion:
          (await subscriptionOptions(payload).currentNoticeVersion?.(
            payload,
          )) ?? null,
      }

      // Merge, never replace: someone subscribing to a second tag must
      // not have confirmed consent for the first reset to pending.
      const subscriptions = (subscriber?.subscriptions ?? []).map(flattenTag)

      for (const tag of tags) {
        const index = subscriptions.findIndex((row) => row.tag === tag.id)

        if (index === -1) {
          subscriptions.push({
            tag: tag.id as (typeof subscriptions)[number]['tag'],
            status: 'pending',
            requestedAt: now,
            source,
            ...shown,
          })
          continue
        }

        // Already confirmed: left alone, timestamps included. Re-requesting
        // an existing subscription is not a reason to reopen consent.
        if (subscriptions[index]!.status === 'subscribed') continue

        subscriptions[index] = {
          ...subscriptions[index]!,
          status: 'pending',
          requestedAt: now,
          source,
          ...shown,
        }
      }

      const tokens = {
        confirmationExpiresAt: confirmationExpiry(),
        confirmationTokenHash: hashToken(confirmationToken),
      }
      if (subscriber) {
        await payload.update({
          collection: SUBSCRIBERS_SLUG,
          id: subscriber.id,
          data: {
            ...tokens,
            subscriptions,
            // Only a blank is filled; a name the person set is never
            // overwritten.
            ...(subscriber.name || !name ? {} : { name }),
          },
          depth: 0,
          overrideAccess: true,
          req,
        })
      } else {
        await payload.create({
          collection: SUBSCRIBERS_SLUG,
          data: {
            ...tokens,
            email,
            ...(name ? { name } : {}),
            preferredLocale: locale,
            subscriptions,
          },
          depth: 0,
          overrideAccess: true,
          req,
        })
      }

      await sendConfirmationRequest({
        email,
        // An account's own language, as its other mail: a link in another
        // loses its token when the page moves to theirs. Else the page's.
        locale: mailLocale(
          payload,
          ...accounts.map((account) => account.preferredLocale),
          locale,
        ),
        payload,
        pending: subscriptions.filter((row) => row.status === 'pending'),
        req,
        token: confirmationToken,
      })
    } catch (error) {
      // Logged, never surfaced: a 500 would leak the difference between
      // "this address broke something" and "this address is fine".
      payload.logger.error({ err: error, msg: 'Newsletter subscribe failed' })
    }

    return ok()
  },
}
