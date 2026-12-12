// What a module's server code needs to send: the transactional and bulk
// delivery paths with the plugin's guards, the queue a write's mail waits
// on, the site as a message describes it, the sender, and the text message
// through the SMS plugin the site installs. It is the server plugin's
// code and framework-free; the entry is named `./server` for where it runs.
export {
  batchMaxOf,
  deliverBatch,
  deliverEmail,
  hasBulkTransport,
  type DeliverOptions,
  type OutboundEmail,
} from './deliver'
export { afterAnswer } from './after-answer'
export type { SentMark } from './sent-mark'
export { deliverQueuedMail } from './mail-queue'
export { siteEmailContext } from './context'
export { emailSender, formatMailbox } from './sender'
export { sendSms, smsConfigured } from './sms'
export { smsSegments } from '../sms/segments'
export type { BatchMessage } from './bulk/types'
export { messagingOptions, type AppMessages } from '../options'
// The ICU formatter the email kit words its messages with, for a module
// that words a sentence on the server and does not depend on the kit.
export { formatMessage, withAppMessages } from '../email/messages'
