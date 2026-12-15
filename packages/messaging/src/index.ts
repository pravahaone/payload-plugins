export { MESSAGING_PLUGIN_SLUG, messagingPlugin } from './plugin'
export {
  getMessagingOptions,
  type AppMessages,
  type MailIdentity,
  type MessagingOptions,
  type ResolvedMessagingOptions,
} from './options'
export { NEUTRAL_THEME, type MailTheme } from './email/theme'
export { resendBulk } from './delivery/bulk/resend'
export type {
  BatchMessage,
  BatchRequest,
  BatchResult,
  BulkMailer,
} from './delivery/bulk/types'
export { sinkSmsAdapter } from './sms/sink'
