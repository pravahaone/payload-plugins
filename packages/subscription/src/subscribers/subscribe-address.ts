import type { PayloadRequest } from 'payload'

import { withTransaction } from '@pravahaone/shared/payload'

import { hardSuppressionOf } from '../lib/suppress'
import {
  confirmationExpiry,
  createToken,
  hashToken,
  withinResubscribeCooldown,
} from '../lib/tokens'
import { subscriptionOptions } from '../options'
import { SUBSCRIBERS_SLUG } from '../slugs'
import type { Subscriber } from '../types'
import { findAccounts, mailLocale, stopsMail } from './accounts'
import { flattenTag, sendConfirmationRequest } from './confirmation-request'
import { subscribableTags } from './fields'

/** What the subscribe form asked, as the endpoint cleaned it. */
export type SubscribeRequest = {
  email: string
  locale: string
  name?: string
  source: string
  tags: string[]
}

/**
 * Starts a double opt-in for one address and the tags it asked for: a
 * `pending` subscription per tag, merged into the subscriber's others, and
 * the confirmation mail queued in the same transaction. Does nothing for an
 * address that is hard-suppressed, belongs to a restricted or memorialized
 * account, or asked within the cooldown. Runs after the subscribe form's
 * answer, so the answer takes the same time for every address.
 */
export const subscribeAddress = async (
  { email, locale, name, source, tags: tagSlugs }: SubscribeRequest,
  req: PayloadRequest,
): Promise<void> => {
  const { payload } = req
  await withTransaction(req, async () => {
    const tags = await subscribableTags({ payload, req, slugs: tagSlugs })

    if (tags.length === 0) return

    // A hard suppression is not overridden by a form submission. A plain
    // `unsubscribed` is: someone opting in again has changed their mind
    // and is entitled to.
    if (await hardSuppressionOf({ email, payload, req })) return

    const existing = await payload.findOne({
      collection: SUBSCRIBERS_SLUG,
      where: { email: { equals: email } },
      depth: 0,
      overrideAccess: true,
      req,
    })

    const now = new Date().toISOString()
    // The plugin's type, so an app with no generated types gets its fallback.
    const subscriber = existing as null | Subscriber
    const accounts = await findAccounts(payload, [subscriber ?? { email }], req)
    const confirmationToken = createToken()

    // An address whose account is restricted or memorialized is not
    // subscribed by a form; lifting either is a staff act. Same 200, or
    // the answer would tell who is a child.
    if (accounts.some(stopsMail)) return

    // Within the cooldown of the latest request: same 200, no write, no
    // mail. Read from the existing rows, so a first request always passes.
    if (withinResubscribeCooldown(subscriber?.subscriptions)) return

    // What the person was shown: the privacy notice's version and the
    // page's language, kept with each row this request opens.
    const shown = {
      locale,
      noticeVersion:
        (await subscriptionOptions(payload).currentNoticeVersion?.(payload)) ??
        null,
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
  })
}
