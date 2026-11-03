import type { Endpoint } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import { suppressAddress } from '../../lib/suppress'
import { subscriptionOptions } from '../../options'
import { SUBSCRIBERS_SLUG } from '../../slugs'
import type { Subscriber } from '../../types'
import { flattenTag } from '../confirmation-request'

/**
 * `POST /api/subscribers/unsubscribe`: stop mailings.
 *
 * The most reliable endpoint in the system, because someone who cannot
 * unsubscribe reports the message as spam instead, and enough of those put
 * the sending domain on blocklists. Unsubscribe failing is worse for
 * deliverability than never sending at all. So it always succeeds from the
 * caller's point of view (an unknown token returns 200), the token is
 * never rotated or consumed (a link in a two-year-old email must still
 * work), and it is idempotent.
 *
 * One-click unsubscribe (RFC 8058): mailings carry `List-Unsubscribe` and
 * `List-Unsubscribe-Post`, and the mailbox provider POSTs here directly
 * with no browser and no session, which is why this reads the token from
 * the body or the query string and needs no authentication.
 */
export const unsubscribeEndpoint: Endpoint = {
  method: 'post',
  path: '/unsubscribe',
  handler: async (req) => {
    const { payload } = req

    let token = ''
    let tagSlug: string | null = null

    try {
      const body = await readJsonBody<{
        token?: unknown
        tag?: unknown
      }>(req)
      if (typeof body.token === 'string') token = body.token
      if (typeof body.tag === 'string') tagSlug = body.tag
    } catch {
      token = ''
    }

    // Providers append the token to the List-Unsubscribe URL rather than
    // sending a body.
    if (!token) {
      const url = new URL(req.url ?? '', 'http://unsubscribe.invalid')
      token = url.searchParams.get('token') ?? ''
    }

    const ok = () => Response.json({ ok: true })

    if (!token) return ok()

    try {
      const found = await payload.find({
        collection: SUBSCRIBERS_SLUG,
        where: { unsubscribeToken: { equals: token } },
        depth: 0,
        limit: 1,
        pagination: false,
        overrideAccess: true,
      })

      // Read as the module's type: a site with no generated types gets the
      // fallback rather than Payload's untyped document.
      const subscriber = found.docs[0] as Subscriber | undefined

      if (!subscriber) return ok()

      const now = new Date().toISOString()

      // Without a tag this unsubscribes from everything, which is what a
      // one-click provider request means: the provider knows nothing of
      // tags.
      let tagId: number | string | null = null

      if (tagSlug) {
        const tag = await payload.find({
          collection: subscriptionOptions(payload).tags,
          where: { slug: { equals: tagSlug } },
          depth: 0,
          limit: 1,
          pagination: false,
          overrideAccess: true,
          select: {},
        })

        tagId = tag.docs[0]?.id ?? null
      }

      const subscriptions = (subscriber.subscriptions ?? []).map((row) => {
        const flat = flattenTag(row)

        if (tagId !== null && flat.tag !== tagId) return flat

        // An already-unsubscribed row keeps its original `unsubscribedAt`:
        // it records when something happened, not when it was last touched.
        if (flat.status === 'unsubscribed') return flat

        return { ...flat, status: 'unsubscribed' as const, unsubscribedAt: now }
      })

      await payload.update({
        collection: SUBSCRIBERS_SLUG,
        id: subscriber.id,
        data: { subscriptions },
        depth: 0,
        overrideAccess: true,
        req,
      })

      // A full unsubscribe also adds the address to the do-not-mail list,
      // which outlives the subscriber and stops a later import adding it
      // again. Dropping one tag does not: the reader keeps the others.
      if (tagId === null) {
        await suppressAddress({
          email: subscriber.email,
          payload,
          reason: 'unsubscribed',
          req,
        })
      }
    } catch (error) {
      // Never shown: a failure on an unsubscribe is what makes a person
      // press the spam button.
      payload.logger.error({ err: error, msg: 'Newsletter unsubscribe failed' })
    }

    return ok()
  },
}
