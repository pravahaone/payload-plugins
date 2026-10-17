import type { TaskConfig } from 'payload'

import { sendEmailNow, type OutboundEmail } from '../delivery/deliver'
import { DELIVER_EMAIL_TASK } from '../delivery/mail-queue'

/**
 * Send one message queued with the write it tells of (`deliverEmail` with
 * the write's `req`), once that write has committed. The message is
 * rendered when it is queued, so it says what the write did, whatever has
 * changed since. A provider that refuses it is asked again, later each
 * time; a recipient on a reserved domain is logged, not retried.
 */
export const deliverEmailTask: TaskConfig<{
  input: OutboundEmail
  output: object
}> = {
  slug: DELIVER_EMAIL_TASK,
  inputSchema: [
    { name: 'to', type: 'text', required: true },
    { name: 'subject', type: 'text', required: true },
    { name: 'text', type: 'textarea', required: true },
    { name: 'html', type: 'textarea' },
    { name: 'replyTo', type: 'text' },
    {
      name: 'attachments',
      type: 'array',
      fields: [
        { name: 'content', type: 'textarea', required: true },
        { name: 'contentType', type: 'text', required: true },
        { name: 'filename', type: 'text', required: true },
      ],
    },
  ],
  retries: { attempts: 5, backoff: { delay: 30_000, type: 'exponential' } },
  handler: async ({ input, req: { payload } }) => {
    await sendEmailNow(payload, input)
    return { output: {} }
  },
}
