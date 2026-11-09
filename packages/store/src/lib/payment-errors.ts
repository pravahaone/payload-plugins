/**
 * What went wrong when a card payment was confirmed in the browser, as the
 * message key the page words it by. Stripe words its own errors only in
 * the languages it has, which are not every language a page is read in,
 * so its `message` is never shown: its `code` (and a decline's
 * `decline_code`) names the case, and an error with neither is the
 * page's own failure sentence.
 */
export type PaymentErrorKey =
  | 'authentication'
  | 'declined'
  | 'expired'
  | 'incomplete'
  | 'incorrectCvc'
  | 'incorrectNumber'
  | 'incorrectZip'
  | 'insufficientFunds'
  | 'processing'

const BY_CODE: Record<string, PaymentErrorKey> = {
  card_declined: 'declined',
  expired_card: 'expired',
  incomplete_cvc: 'incomplete',
  incomplete_expiry: 'incomplete',
  incomplete_number: 'incomplete',
  incomplete_zip: 'incomplete',
  incorrect_cvc: 'incorrectCvc',
  incorrect_number: 'incorrectNumber',
  incorrect_zip: 'incorrectZip',
  invalid_cvc: 'incorrectCvc',
  invalid_expiry_month: 'expired',
  invalid_expiry_year: 'expired',
  invalid_number: 'incorrectNumber',
  payment_intent_authentication_failure: 'authentication',
  processing_error: 'processing',
}

const BY_DECLINE: Record<string, PaymentErrorKey> = {
  expired_card: 'expired',
  incorrect_cvc: 'incorrectCvc',
  incorrect_number: 'incorrectNumber',
  incorrect_zip: 'incorrectZip',
  insufficient_funds: 'insufficientFunds',
  processing_error: 'processing',
}

export const paymentErrorKey = (error: {
  code?: string
  decline_code?: string
  type?: string
}): null | PaymentErrorKey =>
  (error.decline_code ? BY_DECLINE[error.decline_code] : undefined) ??
  (error.code ? BY_CODE[error.code] : undefined) ??
  (error.type === 'validation_error' ? 'incomplete' : null)
