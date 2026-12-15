import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import { sendConfirmSubscriptionEmail } from '../email/confirm-subscription'
import { getSubscriptionOptions } from '../options'
import { CONFIRM_PATH } from '../paths'
import type { Subscription } from '../types'
import type { SubscribableTag } from './consent-fields'

/** The id form of a relationship value that may arrive populated. */
type RelationId<T> =
  | Exclude<T, object>
  | (T extends { id: infer I } ? I : never)

/** Returns a subscription with its tag reduced to an id, as writes need it. */
export const flattenTag = <T extends { tag: Subscription['tag'] }>(
  row: T,
): Omit<T, 'tag'> & { tag: RelationId<T['tag']> } => ({
  ...row,
  tag: (typeof row.tag === 'object' && row.tag !== null
    ? row.tag.id
    : row.tag) as RelationId<T['tag']>,
})

/**
 * Mails the confirmation link for the pending subscriptions, naming the tags
 * in the recipient's language, and returns whether it did. Sends nothing when
 * none is pending: every requested tag was already confirmed, and sending
 * then would let anyone mail someone on demand by resubmitting their address.
 */
export const sendConfirmationRequest = async ({
  email,
  locale,
  payload,
  pending,
  req,
  token,
}: {
  email: string
  locale: string
  payload: Payload
  pending: readonly { tag: number | string }[]
  req?: PayloadRequest
  token: string
}): Promise<boolean> => {
  if (pending.length === 0) return false

  const tags = await payload.find({
    collection: getSubscriptionOptions(payload).slugMap.tags,
    where: { id: { in: pending.map((row) => row.tag) } },
    depth: 0,
    limit: pending.length,
    pagination: false,
    locale: locale as TypedLocale,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })

  await sendConfirmSubscriptionEmail(
    payload,
    {
      email,
      locale,
      // A tag with no title in the language is named by its slug.
      tags: (tags.docs as unknown as SubscribableTag[]).map(
        (tag) => tag.title || tag.slug,
      ),
      url: `${payload.config.serverURL}/${locale}${CONFIRM_PATH}?token=${encodeURIComponent(token)}`,
    },
    { req },
  )

  return true
}
