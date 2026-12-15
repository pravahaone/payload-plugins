import type { Endpoint, PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  isSiteLocale,
  readJsonBody,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import { getHardSuppression } from '../../lib/suppress'
import {
  getConfirmationExpiry,
  createToken,
  hashToken,
  isInResubscribeCooldown,
} from '../../lib/tokens'
import { getSubscriptionOptions } from '../../options'
import { SUBSCRIBERS_SLUG } from '../../slugs'
import type { Subscriber, User } from '../../types'
import {
  resolveMailLocale,
  hasVerifiedAddress,
  isMailStopped,
} from '../accounts'
import { flattenTag, sendConfirmationRequest } from '../confirmation-request'
import { getSubscribableTags } from '../consent-fields'

type PreferencesBody = {
  locale?: unknown
  tags?: unknown
}

/**
 * Returns the signed-in member's own subscriber: the one linked to their
 * account, else the one at their address, which is theirs only where the
 * account has verified it (`held` otherwise: it may be someone else's, for
 * all the session proves).
 */
const ownRow = async (
  req: PayloadRequest,
  user: User,
): Promise<{ held: boolean; row?: Subscriber }> => {
  const { docs } = await req.payload.find({
    collection: SUBSCRIBERS_SLUG,
    depth: 0,
    limit: 2,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      or: [
        { account: { equals: user.id } },
        { email: { equals: user.email.toLowerCase() } },
      ],
    },
  })
  const rows = docs as Subscriber[]
  const linked = rows.find(
    (row) => row.account && String(getId(row.account)) === String(user.id),
  )
  if (linked) return { held: false, row: linked }
  const atAddress = rows[0]
  if (!atAddress) return { held: false }
  return hasVerifiedAddress(user)
    ? { held: false, row: atAddress }
    : { held: true }
}

/**
 * The `GET /api/subscribers/preferences` endpoint, which returns the
 * signed-in member's subscriptions, each tag's id and status, for the
 * preference center.
 */
export const preferencesReadEndpoint: Endpoint = {
  method: 'get',
  path: '/preferences',
  handler: async (req) => {
    // Read as the plugin's type: an app with no generated types gets the
    // fallback rather than Payload's untyped document.
    const user = requireUser(
      req,
      'subscription.refusals.signInRequired',
    ) as User
    const { row } = await ownRow(req, user)
    return Response.json({
      subscriptions: (row?.subscriptions ?? []).map((each) => ({
        status: each.status,
        tag: getId(each.tag),
      })),
    })
  },
}

/**
 * The `POST /api/subscribers/preferences` endpoint, the preference center's
 * save for a signed-in member. The body is the whole set of tag slugs wanted,
 * not a change. Removing takes effect at once; adding goes through the same
 * `pending` subscription and emailed confirmation as the public form, since
 * a session proves who is asking, not that they still read the mailbox.
 *
 * No captcha: it only mails the member's own address. Dropping a tag never
 * adds the address to the do-not-mail list. The subscriber is linked to the
 * account on a save where the account's address is verified.
 */
export const savePreferencesEndpoint: Endpoint = {
  method: 'post',
  path: '/preferences',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(
      req,
      'subscription.refusals.signInRequired',
    ) as User

    // The rows and their confirmation mail in one transaction: the mail is
    // queued with the write and sent once it commits.
    return withTransaction(req, async () => {
      const body = await readJsonBody<PreferencesBody>(req)
      const requestedSlugs = Array.isArray(body.tags)
        ? body.tags.filter((slug): slug is string => typeof slug === 'string')
        : []

      // Only subscribable tags may be added; a retired or unknown slug is
      // dropped. Removal is never gated on this: leaving a mailing must work
      // for a tag that has since been retired.
      const activeTags = await getSubscribableTags({
        payload,
        req,
        slugs: requestedSlugs,
      })

      const { held, row } = await ownRow(req, user)
      const email = row?.email ?? user.email.toLowerCase()
      const requestedIds = new Set(activeTags.map((tag) => tag.id))
      const existing = (row?.subscriptions ?? []).map(flattenTag)
      const now = new Date().toISOString()

      const subscriptions = existing.map((each) => {
        if (requestedIds.has(each.tag)) return each
        // An unsubscribed row keeps its original `unsubscribedAt`.
        if (each.status === 'unsubscribed') return each

        return { ...each, status: 'unsubscribed' as const, unsubscribedAt: now }
      })

      // A restricted account, an address another person's subscriber has, or
      // one that is hard-suppressed may still remove but may not add, for the
      // reasons the subscribe and confirm endpoints enforce.
      const blockedTags: string[] = []
      const skippedTags: string[] = []
      const canAdd =
        !held &&
        !isMailStopped(user) &&
        !(await getHardSuppression({ email, payload, req }))

      const cooldownActive = isInResubscribeCooldown(row?.subscriptions)
      // What the member was shown, kept with each row this save opens.
      const shown = {
        locale: isSiteLocale(payload, body.locale) ? body.locale : null,
        noticeVersion:
          (await getSubscriptionOptions(payload).currentNoticeVersion?.(
            payload,
          )) ?? null,
      }
      const added: { tag: number | string }[] = []

      for (const tag of activeTags) {
        const index = subscriptions.findIndex((each) => each.tag === tag.id)

        // Already subscribed or pending: nothing to do, whatever `canAdd` or
        // the cooldown say. Re-requesting an existing row never reopens
        // consent.
        if (index !== -1 && subscriptions[index]!.status !== 'unsubscribed') {
          continue
        }

        if (!canAdd) {
          blockedTags.push(tag.slug)
          continue
        }

        // A cooldown is about pacing repeat requests, not a policy refusal:
        // reported apart from the blocked tags, so the page says to try later.
        if (cooldownActive) {
          skippedTags.push(tag.slug)
          continue
        }

        const pending = {
          tag: tag.id as (typeof subscriptions)[number]['tag'],
          status: 'pending' as const,
          requestedAt: now,
          source: 'account page',
          ...shown,
        }

        if (index === -1) {
          subscriptions.push(pending)
        } else {
          subscriptions[index] = { ...subscriptions[index]!, ...pending }
        }

        added.push(pending)
      }

      const confirmationToken = added.length > 0 ? createToken() : undefined
      const data = {
        // Linked only from a proven address: a subscriber an unverified account
        // created is confirmed by whoever owns the mailbox, and must not
        // then show on the stranger's account page.
        ...(hasVerifiedAddress(user) ? { account: user.id } : {}),
        subscriptions,
        ...(confirmationToken
          ? {
              confirmationExpiresAt: getConfirmationExpiry(),
              confirmationTokenHash: hashToken(confirmationToken),
            }
          : {}),
      }

      if (row) {
        await payload.update({
          collection: SUBSCRIBERS_SLUG,
          data,
          depth: 0,
          id: row.id,
          overrideAccess: true,
          req,
        })
      } else if (added.length > 0) {
        await payload.create({
          collection: SUBSCRIBERS_SLUG,
          data: { ...data, email, ...(user.name ? { name: user.name } : {}) },
          depth: 0,
          overrideAccess: true,
          req,
        })
      }

      if (confirmationToken) {
        await sendConfirmationRequest({
          email,
          locale: resolveMailLocale(
            payload,
            user.preferredLocale,
            row?.preferredLocale,
          ),
          payload,
          pending: added,
          req,
          token: confirmationToken,
        })
      }

      return Response.json({ ok: true, blockedTags, skippedTags })
    })
  },
}
