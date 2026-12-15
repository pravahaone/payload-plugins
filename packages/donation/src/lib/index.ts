/**
 * Helpers of the donation plugin that need no Payload instance and no React.
 * @packageDocumentation
 */
export { giftYearOf, giftZoneOf } from './gift-zone'
export { DONATION_DONATIONS_TARGET } from './inbox'
export { getLetterDonor } from './letter-donor'
export { isSkippedCodePoint } from './is-skipped-code-point'
export { coveredFeeOf, type ProcessingFeeRates } from './processing-fee'
export { DONATION_SEGMENT, donationPath } from './routes'
export {
  isRecurringDonationRunning,
  isRecurringDonationStatus,
} from './recurring-status'
export {
  isOrganizationsOwn,
  receiptingEntityIdOf,
  type DonationReceipt,
} from './receipt'
export { STAMP_HEIGHT, STAMP_WIDTH } from './signature-stamp-dimensions'
export { standingAmountOf } from './standing-amount'
