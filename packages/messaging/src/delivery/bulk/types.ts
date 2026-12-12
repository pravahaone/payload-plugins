/** One message, to a single address (see `BulkMailer.sendBatch`). */
export type BatchMessage = {
  html: string
  /**
   * What a report of a refused message names it by, in place of its
   * address, such as `subscriber 17`. Logs keep it, so it holds no personal
   * data. Without it, a message is named by its place in what reached the
   * provider, after the reserved recipients are taken out.
   */
  label?: string
  subject: string
  tags?: { name: string; value: string }[]
  text: string
  to: string
  /** Absolute URL for one-click unsubscribe, per recipient. */
  unsubscribeUrl: string
}

/** One chunk of a mailing, from `Name <address>`; `listId` fills the `List-Id` header. */
export type BatchRequest = {
  from: string
  /**
   * Stable across retries: a new key on a retry is no key at all, and mails
   * people twice.
   */
  idempotencyKey: string
  listId: string
  messages: BatchMessage[]
  /** Where replies go. */
  replyTo: string
}

/**
 * A chunk's outcome: `accepted` in request order, without any message the
 * provider refused on its own; `error` when the whole call failed, which
 * stops the mailing.
 */
export type BatchResult = {
  accepted: string[]
  error?: string
  /** Seconds to wait before retrying, when the failure was rate limiting. */
  retryAfterSeconds?: number
  /**
   * What the caller logs about a chunk: the messages the provider refused,
   * or a chunk counted as sent that it cannot be sure of.
   */
  warning?: string
}

/**
 * A provider that sends a chunk of a mailing, such as a newsletter issue, in
 * one call; `payload.sendEmail` sends one message per call, with no
 * idempotency key. `deliverBatch` puts the sink and the refusal of reserved
 * domains in front, so an implementation holds only the provider's request
 * shape.
 */
export type BulkMailer = {
  /** The most messages one `sendBatch` accepts; the caller chunks to it. */
  batchMax: number
  /** The provider's name, such as `'resend'`. */
  name: string
  /**
   * One recipient per message, never a shared `to`: it would show everyone's
   * address, and a message carries one `List-Unsubscribe`. Rate limiting is
   * retryable, not thrown, so the caller resends the chunk with the same key.
   */
  sendBatch: (request: BatchRequest) => Promise<BatchResult>
}
