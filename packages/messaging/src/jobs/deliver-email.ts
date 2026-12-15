import type { PayloadRequest, TaskConfig } from 'payload'

import { sendEmailNow, type OutboundEmail } from '../delivery/deliver'
import { DELIVER_EMAIL_TASK } from '../delivery/mail-queue'
import { updateSentMark, type SentMark } from '../delivery/sent-mark'
import { getMessagingOptions } from '../options'

/**
 * How many times a refused message is tried again: twelve tries over about
 * seventeen hours, longer than a provider's usual outage.
 */
const ATTEMPTS = 11

/** A queued message, with the mark it sets once it is sent. */
type QueuedEmail = OutboundEmail & { sentMark?: SentMark }

/** Returns what a failed mail job keeps: who it was for and its subject. */
const keptOfFailed = ({ subject, to }: Partial<OutboundEmail>) => ({
  subject,
  to,
})

/**
 * The `messagingDeliverEmail` task, which sends one message queued with the
 * write it tells of (`deliverEmail` with the write's `req`) once that write
 * has committed. The message is rendered when it is queued, so it says what
 * the write did, whatever has changed since. A provider that refuses it is
 * asked again, later each time; a recipient on a reserved domain is logged,
 * not retried. Once sent, it sets the mark it was queued with.
 *
 * Delivery is at least once: a run stopped between the provider's answer and
 * the job's end sends the message again, since a single send carries no
 * idempotency key, and so does a provider that answers after the send's time
 * limit.
 */
export const deliverEmailTask: TaskConfig<{
  input: QueuedEmail
  output: object
}> = {
  slug: DELIVER_EMAIL_TASK,
  inputSchema: [
    { name: 'to', type: 'text', required: true },
    { name: 'subject', type: 'text', required: true },
    { name: 'text', type: 'textarea', required: true },
    { name: 'html', type: 'textarea' },
    { name: 'replyTo', type: 'text' },
    { name: 'cc', type: 'text' },
    { name: 'bcc', type: 'text' },
    { name: 'from', type: 'text' },
    {
      name: 'attachments',
      type: 'array',
      fields: [
        { name: 'content', type: 'textarea', required: true },
        { name: 'contentType', type: 'text', required: true },
        { name: 'encoding', type: 'text' },
        { name: 'filename', type: 'text', required: true },
      ],
    },
    { name: 'sentMark', type: 'json' },
  ],
  retries: {
    attempts: ATTEMPTS,
    backoff: { delay: 30_000, type: 'exponential' },
  },
  handler: async ({ input, req: { payload } }) => {
    await sendEmailNow(payload, input)
    return { output: {} }
  },
  // A mark that cannot be written is logged, never thrown: on a throw here
  // Payload fails the job for good though the message went, and keeps the
  // whole message in its input, since `onFail` is not called.
  onSuccess: async ({ input, req }) => {
    const { sentMark } = (input ?? {}) as QueuedEmail
    if (!sentMark) return
    try {
      await updateSentMark(req.payload, sentMark, req)
    } catch (error) {
      req.payload.logger.error({
        collection: sentMark.collection,
        err: error,
        id: String(sentMark.id),
        msg: 'messaging: the message was sent, but its document could not be marked so',
      })
    }
  },
  // After the last attempt the message itself goes: from the job's input,
  // from the earlier attempts' log entries, and from the entry Payload is
  // about to write for this one, which shares `input`.
  onFail: async ({ input, job, req, taskStatus }) => {
    if ((taskStatus?.totalTried ?? 0) < ATTEMPTS) return
    const kept = keptOfFailed(input as Partial<OutboundEmail>)
    const message = input as Record<string, unknown>
    for (const key of Object.keys(message)) {
      if (!(key in kept)) delete message[key]
    }
    await req.payload.db.updateOne({
      collection: 'payload-jobs',
      data: {
        input: kept,
        log: (job.log ?? []).map((entry) => ({
          ...entry,
          input: keptOfFailed((entry.input ?? {}) as Partial<OutboundEmail>),
        })),
      },
      id: job.id,
      req,
    })
  },
}

/** The task that deletes mail jobs that failed for good. */
const DELETE_FAILED_MAIL_TASK = 'messagingDeleteFailedMail'

/**
 * Deletes the mail jobs that failed for good once `mail.failedJobDays` have
 * passed since their last attempt (30 by default; `false` keeps them), and
 * returns how many it deleted.
 */
export const deleteFailedMail = async (
  req: PayloadRequest,
  now: number = Date.now(),
): Promise<number> => {
  const days = getMessagingOptions(req.payload).mail.failedJobDays
  if (days === false) return 0
  const { docs } = await req.payload.delete({
    collection: 'payload-jobs',
    overrideAccess: true,
    req,
    where: {
      and: [
        { taskSlug: { equals: DELIVER_EMAIL_TASK } },
        { hasError: { equals: true } },
        {
          updatedAt: {
            less_than: new Date(now - days * 86_400_000).toISOString(),
          },
        },
      ],
    },
  })
  return docs.length
}

/**
 * The `messagingDeleteFailedMail` task, which runs {@link deleteFailedMail}
 * once a day (cron `0 50 3 * * *`) on the `default` queue.
 */
export const deleteFailedMailTask: TaskConfig<{
  input: Record<string, never>
  output: { deleted: number }
}> = {
  slug: DELETE_FAILED_MAIL_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'deleted', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 50 3 * * *', queue: 'default' }],
  handler: async ({ req }) => ({
    output: { deleted: await deleteFailedMail(req) },
  }),
}
