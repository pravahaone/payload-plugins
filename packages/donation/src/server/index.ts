/**
 * Server functions of the donation plugin that an app may call: the receipt
 * email, the letter verification codes and a checkout's state.
 * @packageDocumentation
 */
export { sendDonationReceiptEmail } from '../email/receipt'
export { getCheckoutState } from './checkout-state'
export {
  computeAnnualLetterVerificationCode,
  computeDonationVerificationCode,
  parseVerificationCode,
  verifyAnnualLetterCode,
  verifyDonationCode,
} from './verification-code'
