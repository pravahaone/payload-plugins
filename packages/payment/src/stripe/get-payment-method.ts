import type { PaymentMethod } from '../lib/payment-methods'

/**
 * Returns the plugin's payment method for the type Stripe names on a charge
 * (`payment_method_details.type`): a card and the wallets over one are a
 * card, a bank debit of any scheme is a bank transfer, PayPal is PayPal,
 * anything else is other. The processor is never the method; the type
 * itself is kept beside it as `processorMethod`.
 */
export const getPaymentMethod = (
  type: null | string | undefined,
): PaymentMethod => {
  if (type === 'card' || type === 'card_present' || type === 'link') {
    return 'card'
  }
  if (type === 'paypal') return 'paypal'
  if (
    type === 'us_bank_account' ||
    type === 'ach_debit' ||
    type === 'sepa_debit' ||
    type === 'bacs_debit' ||
    type === 'acss_debit' ||
    type === 'au_becs_debit' ||
    type === 'nz_bank_account'
  ) {
    return 'bank-transfer'
  }
  return 'other'
}
