import type { BatchRequest, BatchResult, BulkMailer } from './types'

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

        return {
          accepted: [],
          error: `resend ${response.status}: ${body.slice(0, 500)}`,
          // Resend's own failure is retried on the same key; a 4xx is ours.
          ...(response.status >= 500 ? { retryAfterSeconds: 60 } : {}),
        }
      }

      // Resend returns `data` positionally: entry n corresponds to message n.
      const payload = (await response.json()) as { data?: { id?: string }[] }
      const accepted = messages
        .filter((_, index) => Boolean(payload.data?.[index]?.id))
        .map((message) => message.to)

      return { accepted }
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
