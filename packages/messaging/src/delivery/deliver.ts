import type { BasePayload, PayloadRequest, SendEmailOptions } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'

import { getMessagingOptions } from '../options'
import type { BatchRequest, BatchResult } from './bulk/types'
import { isMailQueued, queueEmail } from './mail-queue'
import { updateSentMark, type SentMark } from './sent-mark'
import { writeToMailSink } from './sink'

/**
 * The Payload instances already warned that the plugin is missing or
 * disabled, so that an app hears it once.
 */
const warned = new WeakSet<BasePayload>()

/** Domains reserved as permanently unroutable (RFC 2606 / 6761). */
const UNDELIVERABLE = [
  '.invalid',
  '.test',
  '.example',
  '.localhost',
  '@example.com',
  '@example.net',
  '@example.org',
]

/**
 * Returns whether an address is reserved as unroutable. Such an address is
 * never handed to the provider, where it would bounce and count against the
 * sending domain.
 */
const isUndeliverable = (to: string): boolean => {
  const address = normalizeEmail(to)

  return UNDELIVERABLE.some((suffix) => address.endsWith(suffix))
}

/**
 * A file sent with a message: `content` is base64 of its bytes, with
 * `encoding: 'base64'`. Without `encoding`, a `text/` type's content is read
 * as the text itself and any other type's as base64.
 */
type EmailAttachment = {
  content: string
  contentType: string
  encoding?: 'base64'
  filename: string
}

/**
 * Returns an attachment as base64 with `encoding: 'base64'`, since Nodemailer
 * reads a string as text unless told and Resend reads it as base64.
 */
const asBase64 = ({
  content,
  contentType,
  encoding,
  filename,
}: EmailAttachment): Required<EmailAttachment> => ({
  content:
    encoding === 'base64' || !contentType.startsWith('text/')
      ? content
      : Buffer.from(content, 'utf8').toString('base64'),
  contentType,
  encoding: 'base64',
  filename,
})

/** One transactional message: the text part is what every message must have. */
export type OutboundEmail = {
  attachments?: EmailAttachment[]
  /** Hidden copies, a list split by commas. */
  bcc?: string
  /** Copies, a list split by commas. */
  cc?: string
  /** The sender, where it is not the app's (a form's own `emailFrom`). */
  from?: string
  html?: string
  /**
   * Where a reply goes, when it is not the sender, such as the visitor a
   * notice to staff is about.
   */
  replyTo?: string
  subject: string
  text: string
  to: string
}

/** How a message is sent: the request it belongs to, when it belongs to one. */
export type DeliverOptions = {
  /**
   * The request whose write the message tells of; inside its transaction the
   * message is queued with the write.
   */
  req?: PayloadRequest
  /**
   * A checkbox on the document the message is about, set once the message is
   * sent, not when it is queued.
   */
  sentMark?: SentMark
}

/**
 * Sends one transactional message through Payload's email adapter. Given the
 * `req` of a write still in its transaction, it queues the message on the
 * `mail` queue with the write, to be sent once that commits and never after
 * a rollback; anything else is sent at once. A provider that does not answer
 * within 15 seconds fails the send.
 */
export const deliverEmail = async (
  payload: BasePayload,
  message: OutboundEmail,
  { req, sentMark }: DeliverOptions = {},
): Promise<void> => {
  if (!isMailQueued(payload) && !warned.has(payload)) {
    warned.add(payload)
    const why = getMessagingOptions(payload).disabled
      ? 'is disabled'
      : 'is not among the plugins'
    payload.logger.warn(
      `messaging: messagingPlugin ${why}, so mail is sent at once rather than after its write commits, and without the site's sender.`,
    )
  }
  if (req?.transactionID && isMailQueued(payload)) {
    await queueEmail(payload, message, req, sentMark)
    return
  }
  await sendEmailNow(payload, message)
  if (sentMark) await updateSentMark(payload, sentMark, req)
}

/** How long one message may wait for the mail provider's answer. */
const SEND_LIMIT_MS = 15_000

/**
 * Waits for a send to the mail provider, or throws once `SEND_LIMIT_MS` has
 * passed without an answer, so a stalled provider holds neither the request
 * nor its transaction nor the job run. The send itself is not stopped and
 * may still be delivered, as an answer lost on the way may be.
 */
export const awaitSendWithTimeout = async <T>(send: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `messaging: the mail provider did not answer within ${SEND_LIMIT_MS / 1000} seconds.`,
          ),
        ),
      SEND_LIMIT_MS,
    )
  })
  try {
    return await Promise.race([send, limit])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Sends a message at once. The sink is written first, whatever happens next.
 * A reserved recipient is logged and skipped, never thrown, with the body
 * logged only where the sink is set, since the body holds sign-in links and
 * codes. A provider that does not answer in time fails the send
 * (`awaitSendWithTimeout`).
 */
export const sendEmailNow = async (
  payload: BasePayload,
  {
    attachments,
    bcc,
    cc,
    from,
    html,
    replyTo,
    subject,
    text,
    to,
  }: OutboundEmail,
): Promise<void> => {
  writeToMailSink(payload, { from, html, replyTo, subject, text, to })

  // A reserved address in a list is left out, as `screenEmail` does.
  const kept = normalizeRecipients(to).filter(
    (entry) => !isUndeliverable(getRecipientAddress(entry)),
  )
  if (kept.length === 0) {
    const development = Boolean(getMessagingOptions(payload).mail.sink)
    const bodyNote = development ? ' Body follows.' : ''
    payload.logger.info(
      { subject, to },
      `Skipping email: the recipient domain is reserved as undeliverable (RFC 2606 / 6761).${bodyNote}`,
    )
    if (development) payload.logger.info({ text }, 'Email body (not sent)')

    return
  }

  const message = {
    attachments: attachments?.map(asBase64),
    ...(bcc ? { bcc } : {}),
    ...(cc ? { cc } : {}),
    ...(from ? { from } : {}),
    html,
    ...(replyTo ? { replyTo } : {}),
    subject,
    text,
    to: kept.map(getRecipientAddress).join(', '),
  }
  // Copies are screened with the sender, as any other message is.
  if (!bcc && !cc) screened.add(message)
  await awaitSendWithTimeout(payload.sendEmail(message))
}

/** Messages `sendEmailNow` has already written to the sink and checked. */
const screened = new WeakSet<object>()

/** A recipient as Nodemailer takes one: an address, or a name and address. */
type Recipient = string | { address: string; name?: string }

const getRecipientAddress = (entry: Recipient): string =>
  typeof entry === 'string' ? entry : entry.address

/** Matches a comma outside a quoted name, as in `"Doe, John" <j@x.org>`. */
const UNQUOTED_COMMA = /,(?=(?:[^"]*"[^"]*")*[^"]*$)/

/**
 * Returns the recipients of a `to`, `cc` or `bcc`, with a comma-separated
 * string split into one per address.
 */
const normalizeRecipients = (field: unknown): Recipient[] =>
  (
    (Array.isArray(field) ? field : field ? [field] : []) as Recipient[]
  ).flatMap((entry): Recipient[] =>
    typeof entry === 'string'
      ? entry
          .split(UNQUOTED_COMMA)
          .map((address) => address.trim())
          .filter(Boolean)
      : [entry],
  )

/**
 * Screens a message that reached Payload's adapter other than through
 * `deliverEmail` (Payload's form builder calls `payload.sendEmail` itself)
 * as `deliverEmail` does: writes it to the sink and leaves out its reserved
 * recipients. Returns undefined when no recipient is left.
 */
export const screenEmail = (
  payload: BasePayload,
  message: SendEmailOptions,
): SendEmailOptions | undefined => {
  if (screened.has(message)) return message
  const kept = (field: unknown) =>
    normalizeRecipients(field).filter(
      (entry) => !isUndeliverable(getRecipientAddress(entry)),
    )
  const to = kept(message.to)
  const cc = kept(message.cc)
  const bcc = kept(message.bcc)
  writeToMailSink(payload, {
    from: typeof message.from === 'string' ? message.from : undefined,
    html: typeof message.html === 'string' ? message.html : undefined,
    replyTo: typeof message.replyTo === 'string' ? message.replyTo : undefined,
    subject: message.subject ?? '',
    text: typeof message.text === 'string' ? message.text : '',
    to: normalizeRecipients(message.to).map(getRecipientAddress).join(', '),
  })
  if (to.length + cc.length + bcc.length === 0) {
    payload.logger.info(
      { subject: message.subject },
      'Skipping email: every recipient domain is reserved as undeliverable (RFC 2606 / 6761).',
    )
    return undefined
  }
  return {
    ...message,
    bcc: bcc.length ? bcc : undefined,
    cc: cc.length ? cc : undefined,
    to: to.length ? to : undefined,
  }
}

/**
 * Returns whether a mailing has somewhere to go, the bulk mailer or the
 * sink; check it before starting a mailing.
 */
export const hasBulkTransport = (payload: BasePayload): boolean => {
  const { bulk, sink } = getMessagingOptions(payload).mail

  return Boolean(bulk || sink)
}

/**
 * Returns the most messages one `deliverBatch` accepts, for the caller to
 * split a mailing into chunks of: the bulk mailer's `batchMax`, else 100.
 */
export const getBatchMax = (payload: BasePayload): number =>
  getMessagingOptions(payload).mail.bulk?.batchMax ?? 100

/**
 * Sends one chunk of a mailing through the bulk mailer. A reserved recipient
 * counts as accepted and is never sent; without a mailer the sink is the
 * delivery; a chunk over `batchMax` is refused, never truncated.
 */
export const deliverBatch = async (
  payload: BasePayload,
  request: BatchRequest,
): Promise<BatchResult> => {
  const { from, messages, replyTo } = request
  if (messages.length === 0) return { accepted: [] }

  const { bulk, sink } = getMessagingOptions(payload).mail
  const batchMax = bulk?.batchMax ?? 100

  if (messages.length > batchMax) {
    return {
      accepted: [],
      error: `batch of ${messages.length} exceeds the ${batchMax} maximum`,
    }
  }

  for (const message of messages) {
    writeToMailSink(payload, { ...message, from, replyTo })
  }

  const deliverable = messages.filter((message) => !isUndeliverable(message.to))
  const notSent = messages
    .filter((message) => isUndeliverable(message.to))
    .map((message) => message.to)

  if (!bulk) {
    return sink
      ? { accepted: messages.map((message) => message.to) }
      : { accepted: [], error: 'no bulk mailer is configured' }
  }

  if (deliverable.length === 0) return { accepted: notSent }

  const result = await bulk.sendBatch({ ...request, messages: deliverable })
  if (result.error) return result

  return { ...result, accepted: [...result.accepted, ...notSent] }
}
