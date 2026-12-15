import type { BasePayload, CollectionSlug, PayloadRequest } from 'payload'

/**
 * A checkbox that says a message went out: `field` on the document `id` of
 * `collection`, set to true once the provider has taken the message. A
 * message queued with its write sets it when the mail job sends it, so a
 * message that still waits, or that the provider refuses, never sets it.
 */
export type SentMark = {
  collection: CollectionSlug
  field: string
  id: number | string
}

/**
 * Sets a sent message's mark on its document, in `req`'s transaction where
 * it has one.
 */
export const updateSentMark = async (
  payload: BasePayload,
  { collection, field, id }: SentMark,
  req?: PayloadRequest,
): Promise<void> => {
  await payload.update({
    collection,
    data: { [field]: true },
    depth: 0,
    id,
    overrideAccess: true,
    req,
  })
}
