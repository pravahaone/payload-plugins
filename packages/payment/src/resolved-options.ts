/**
 * What the app reads of the installed plugin: the resolved options, the
 * slugs of its collections and the minutes a bank feed's schedule leaves
 * between reads. It imports none of the plugin's collections or hooks.
 * @packageDocumentation
 */
export { getMinutesBetweenRuns } from './get-minutes-between-runs'
export { getPaymentOptions, type ResolvedPaymentOptions } from './options'
export {
  INCOMING_PAYMENTS_SLUG,
  PAYER_PAIRINGS_SLUG,
  PAYMENT_REPORTS_SLUG,
} from './slugs'
