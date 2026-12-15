/**
 * Helpers of the donation plugin that need no Payload instance and no React.
 * @packageDocumentation
 */
export { getDonationYear, getDonationTimezone } from './donation-zone'
export { DONATION_DONATIONS_TARGET } from './inbox-target-name'
export { getLetterDonor } from './get-letter-donor'
export { isSkippedCodePoint } from './is-skipped-code-point'
export { getCoveredFee, type ProcessingFeeRates } from './processing-fee'
export { DONATION_SEGMENT, buildDonationPath } from './routes'
export {
  isRecurringDonationRunning,
  isRecurringDonationStatus,
} from './recurring-status'
export {
  isReceiptedByOrganization,
  getReceiptingEntityId,
  type DonationReceipt,
} from './receipt'
export { STAMP_HEIGHT, STAMP_WIDTH } from './signature-stamp-dimensions'
export { getNetAmount } from './standing-amount'
