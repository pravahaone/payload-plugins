import type { Endpoint } from 'payload'

import {
  readJsonBody,
  createRefusalError,
  isSiteLocale,
  withTransaction,
} from '@pravahaone/shared/payload'

import { clearSoftSuppression } from '../../lib/suppress'
import { hashToken } from '../../lib/tokens'
import { SUBSCRIBERS_SLUG } from '../../slugs'
import type { Subscriber } from '../../types'
import { getSubscriberAccounts, isMailStopped } from '../accounts'
import { flattenTag } from '../confirmation-request'

/**
 * The `POST /api/subscribers/confirm-subscription` endpoint, which completes
 * a double opt-in, or answers `400` for a link that is invalid or expired. A
 * `POST`, never a `GET`, so a mail scanner fetching the link confirms
 * nothing. It proves control of the mailbox and nothing else: an account at
 * the address is neither verified nor linked by it.
 */
export const confirmSubscriptionEndpoint: Endpoint = {
  method: 'post',
  path: '/confirm-subscription',
  handler: async (req) => {
    const { payload } = req
    const body = await readJsonBody<{
      locale?: unknown
      token?: unknown
    }>(req)
    const token = typeof body.token === 'string' ? body.token : ''

    const invalid = () =>
      createRefusalError(
        400,
        'subscription.refusals.linkInvalid',
        'That confirmation link is no longer valid.',
      )

    if (!token) throw invalid()

    // The rows and the lifted unsubscribe are written together, or neither.
    return withTransaction(req, async () => {
      // The plugin's type, so an app with no generated types gets its fallback.
      const subscriber = (await payload.findOne({
        collection: SUBSCRIBERS_SLUG,
        where: { confirmationTokenHash: { equals: hashToken(token) } },
        depth: 0,
        overrideAccess: true,
        req,
      })) as Subscriber | null

      if (!subscriber) throw invalid()

      // The link carries only the token, so expiry is checked here.
      const expiresAt = subscriber.confirmationExpiresAt
        ? new Date(subscriber.confirmationExpiresAt).getTime()
        : 0

      if (!expiresAt || expiresAt < Date.now()) throw invalid()

      // An address whose account is restricted or memorialized cannot
      // confirm, even by a link mailed before; `invalid()` explains nothing,
      // since whoever holds the link may not be the person the account is
      // about.
      if (
        (await getSubscriberAccounts(payload, [subscriber], req)).some(
          isMailStopped,
        )
      ) {
        throw invalid()
      }

      const now = new Date().toISOString()

      // Only `pending` rows are promoted: a confirmed row keeps its
      // `confirmedAt`, the consent evidence, and an old link never resurrects
      // an `unsubscribed` one.
      const subscriptions = (subscriber.subscriptions ?? []).map((row) => {
        const flat = flattenTag(row)

        if (flat.status !== 'pending') return flat

        return { ...flat, status: 'subscribed' as const, confirmedAt: now }
      })

      await payload.update({
        collection: SUBSCRIBERS_SLUG,
        id: subscriber.id,
        data: {
          // Single use: neither a replay nor an archived mail confirms again.
          confirmationExpiresAt: null,
          confirmationTokenHash: null,
          // The language chosen on the confirmation page, if any.
          ...(isSiteLocale(payload, body.locale)
            ? { preferredLocale: body.locale }
            : {}),
          subscriptions,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })

      // A soft suppression left by an earlier unsubscribe is lifted, here
      // only, and only where a row was confirmed: proof of mailbox control
      // for a new subscription is what justifies lifting a do-not-mail
      // instruction. Hard reasons are never cleared.
      if (subscriber.subscriptions?.some((row) => row.status === 'pending')) {
        await clearSoftSuppression({ email: subscriber.email, payload, req })
      }

      return Response.json({ ok: true })
    })
  },
}
