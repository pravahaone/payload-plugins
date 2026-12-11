// What a platform reads of the plugin once the site has installed it: the
// options as resolved, the slugs of its collections and global, the minutes
// a bank feed's schedule leaves between reads. A light entry, which brings
// none of the plugin.
export { minutesBetweenRuns } from './policy'
export { paymentOptions, type ResolvedPaymentOptions } from './options'
export {
  INCOMING_PAYMENTS_SLUG,
  PAYER_PAIRINGS_SLUG,
  PAYMENT_INSTRUCTIONS_SLUG,
  PAYMENT_REPORTS_SLUG,
} from './slugs'
