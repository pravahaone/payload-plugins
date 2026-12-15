/**
 * What another plugin's server code needs to send: transactional and bulk
 * delivery with the plugin's checks, the queue a write's mail waits on, the
 * app as a message names it, the sender, and text messages through the SMS
 * plugin the app installs. Framework-free; the entry is named `./server`
 * for where it runs.
 * @packageDocumentation
 */
export {
  getBatchMax,
  deliverBatch,
  deliverEmail,
  hasBulkTransport,
  type DeliverOptions,
  type OutboundEmail,
} from './deliver'
export { runTaskAfterResponse } from './run-task-after-response'
export type { SentMark } from './sent-mark'
export { deliverQueuedMail } from './mail-queue'
export { buildSiteEmailContext } from './build-site-email-context'
export { resolveEmailSender, formatMailbox } from './sender'
export { sendSms, isSmsConfigured } from './sms'
export { countSmsSegments } from '../sms/segments'
export type { BatchMessage } from './bulk/types'
export { getMessagingOptions, type AppMessages } from '../options'
// The ICU formatter the email components word their messages with, for a
// plugin that words a sentence on the server without them.
export { formatMessage, mergeAppMessages } from '../email/messages'
