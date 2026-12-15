import type {
  BatchMessage,
  BatchRequest,
  BatchResult,
  BulkMailer,
} from './types'

const BATCH_URL = 'https://api.resend.com/emails/batch'

/**
 * Resend's documented maximum per batch call, the chunk size callers keep
 * to.
 */
const BATCH_MAX = 100

/**
 * Returns the headers that make a mailing compliant bulk mail, all together:
 * `List-Unsubscribe` with the https: URI and `List-Unsubscribe-Post` for
 * the one-click POST (RFC 8058), as Gmail and Yahoo require; `List-Id`;
 * and `Precedence: bulk` to quiet auto-responders. The https URI is
 * unauthenticated and idempotent, since the mailbox POSTs it unattended.
 * No mailto: URI: it would send an unsubscribe email to an inbox nothing
 * reads.
 */
const listHeaders = (
  unsubscribeUrl: string,
  listId: string,
): Record<string, string> => ({
  'List-Id': listId,
  'List-Unsubscribe': `<${unsubscribeUrl}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  Precedence: 'bulk',
})

/**
 * Returns the `name` of a Resend error body, such as
 * `invalid_idempotent_request`.
 */
const getErrorName = (body: string): unknown => {
  try {
    return (JSON.parse(body) as { name?: unknown }).name
  } catch {
    return undefined
  }
}

/**
 * Returns how a report names message `index`: the caller's label, never the
 * address.
 */
const getMessageName = (messages: BatchMessage[], index: number): string =>
  messages[index]?.label ?? `message ${index}`

/**
 * Returns Resend's own words with each address of the chunk replaced by its
 * message's name, since the caller logs them and Resend may quote one. The
 * longest go first, so one address inside another leaves no part behind.
 */
const withoutAddresses = (text: string, messages: BatchMessage[]): string =>
  messages
    .map(({ to }, index) => ({ index, to }))
    .filter(({ to }) => to)
    .sort((a, b) => b.to.length - a.to.length)
    .reduce(
      (said, { index, to }) =>
        said.replace(
          new RegExp(to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
          () => getMessageName(messages, index),
        ),
      text,
    )

/**
 * Returns Resend as the bulk mailer, through its batch endpoint and not
 * Broadcasts, since consent is kept in Payload. Resend keeps an idempotency
 * key for 24 hours, so a send resumed later relies on the mailing's own
 * progress count; its limit of 10 requests a second per team is shared with
 * the transactional adapter, and the caller paces.
 */
export const resendBulk = ({ apiKey }: { apiKey: string }): BulkMailer => ({
  batchMax: BATCH_MAX,
  name: 'resend',
  sendBatch: async ({
    from,
    idempotencyKey,
    listId,
    messages,
    replyTo,
  }: BatchRequest): Promise<BatchResult> => {
    try {
      const response = await fetch(BATCH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          // Resend's default, `strict`, fails the whole request for one
          // invalid email; `permissive` creates the rest and lists the refused.
          'x-batch-validation': 'permissive',
        },
        body: JSON.stringify(
          messages.map((message) => ({
            from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
            reply_to: replyTo,
            headers: listHeaders(message.unsubscribeUrl, listId),
            ...(message.tags ? { tags: message.tags } : {}),
          })),
        ),
        signal: AbortSignal.timeout(30_000),
      })

      if (response.status === 429) {
        // The one failure the caller can act on: wait and retry the same
        // chunk with the same key.
        const retryAfter = Number(response.headers.get('retry-after') ?? '5')

        return {
          accepted: [],
          error: 'rate-limited',
          retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : 5,
        }
      }

      if (!response.ok) {
        const body = await response.text().catch(() => '')
        const conflict =
          response.status === 409 ? getErrorName(body) : undefined
        // An earlier request under this key is still being sent: wait for
        // it, then ask again with the same key.
        if (conflict === 'concurrent_idempotent_requests') {
          return {
            accepted: [],
            error: 'an earlier request under this key is still in progress',
            retryAfterSeconds: 30,
          }
        }
        // The key was used with another body: an earlier request under it
        // went through, and the chunk has changed since (someone in it
        // unsubscribed). The chunk is counted as sent, and the caller logs it.
        if (conflict === 'invalid_idempotent_request') {
          return {
            accepted: messages.map((message) => message.to),
            warning: `Resend took an earlier request under the key ${idempotencyKey}; this chunk is counted as sent`,
          }
        }

        return {
          accepted: [],
          error: `resend ${response.status}: ${withoutAddresses(body, messages).slice(0, 500)}`,
          // Resend's own failure is retried on the same key; a 4xx is ours.
          ...(response.status >= 500 ? { retryAfterSeconds: 60 } : {}),
        }
      }

      // In permissive mode `data` lists only the emails created, so the
      // refused are found by their request index in `errors`.
      const payload = (await response.json()) as {
        data?: { id?: string }[]
        errors?: { index: number; message: string }[]
      }
      if (!payload.errors) {
        // No `errors`: entry n of `data` is message n.
        return {
          accepted: messages
            .filter((_, index) => Boolean(payload.data?.[index]?.id))
            .map((message) => message.to),
        }
      }
      const refused = new Set(payload.errors.map(({ index }) => index))
      const accepted = messages
        .filter((_, index) => !refused.has(index))
        .map((message) => message.to)
      // The first few reasons only: a chunk holds up to 100 messages. Each
      // is named by its label, so no reader's address reaches the log.
      const reasons = payload.errors
        .slice(0, 5)
        .map(
          ({ index, message }) =>
            `${getMessageName(messages, index)}: ${withoutAddresses(message, messages)}`,
        )
        .join('; ')
      const count = `${refused.size} of ${messages.length} messages`

      // Every message refused is a fault of the request (its sender, say),
      // not of the addresses: the mailing stops rather than walk the list.
      if (accepted.length === 0 && messages.length > 1) {
        return { accepted, error: `resend refused ${count}: ${reasons}` }
      }
      if (refused.size === 0) return { accepted }

      return { accepted, warning: `Resend refused ${count}: ${reasons}` }
    } catch (error) {
      // Retryable: the request may have succeeded with the response lost,
      // and the idempotency key makes a retry safe.
      return {
        accepted: [],
        error: error instanceof Error ? error.message : 'batch send failed',
        retryAfterSeconds: 5,
      }
    }
  },
})
