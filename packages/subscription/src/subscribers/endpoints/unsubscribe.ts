import type { Endpoint } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import { suppressAddress } from '../../lib/suppress'
import { parseUnsubscribeToken } from '../../lib/tokens'
import { getSubscriptionOptions } from '../../options'
import { SUBSCRIBERS_SLUG } from '../../slugs'
import type { Subscriber } from '../../types'
import { flattenTag } from '../confirmation-request'

/**
 * The `POST /api/subscribers/unsubscribe` endpoint, which ends every
 * subscription of the token's subscriber, or one tag's with `tag`. It always
 * answers `200`, an unknown token included, and can be repeated, since
 * someone who cannot unsubscribe reports the mail as spam instead.
 *
 * The token is signed, not stored, and never used up, so a link in an old
 * email still works. A mailbox provider's one-click unsubscribe (RFC 8058)
 * posts here with no browser and no session, so the token is read from the
 * body or the query string and no authentication is needed.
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
      const id = parseUnsubscribeToken(payload, token)
      // The page says done either way; the log is where a link that stopped
      // working, as after a change of the secret, is seen.
      if (!id) {
        payload.logger.warn({
          msg: 'Newsletter unsubscribe link failed its signature check: signed under another secret, or not made by this site',
        })
      }
      // Read as the plugin's type: an app with no generated types gets the
      // fallback rather than Payload's untyped document.
      const subscriber = id
        ? ((await payload.findOne({
            collection: SUBSCRIBERS_SLUG,
            where: { id: { equals: id } },
            depth: 0,
            overrideAccess: true,
          })) as Subscriber | null)
        : null

      if (!subscriber) return ok()

      const now = new Date().toISOString()

      // Without a tag this unsubscribes from everything, which is what a
      // one-click provider request means: the provider knows nothing of
      // tags.
      let tagId: number | string | null = null

      if (tagSlug) {
        // A tag is matched by its id, which never changes, or by its slug.
        const tag = await payload.findOne({
          collection: getSubscriptionOptions(payload).slugMap.tags,
          where: {
            or: [{ id: { equals: tagSlug } }, { slug: { equals: tagSlug } }],
          },
          depth: 0,
          overrideAccess: true,
          select: {},
        })

        // A topic the link no longer finds, as after its slug changed, ends
        // nothing: never every topic the reader meant to keep.
        if (!tag) {
          payload.logger.warn({
            msg: 'Newsletter unsubscribe link names a topic that no longer exists; nothing changed',
          })
          return ok()
        }
        tagId = tag.id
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
