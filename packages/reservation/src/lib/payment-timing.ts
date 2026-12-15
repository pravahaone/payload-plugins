/**
 * A group of payment methods that says when the money moves: a card (with the
 * wallets that use one), a bank debit, or PayPal.
 */
export type PaymentTiming = 'bank-transfer' | 'card' | 'paypal'

/**
 * Returns when a booking's money moves, by how it was paid: a payment in
 * progress is a bank debit, from its status alone; else the processor's latest
 * entry names the method. Money staff recorded, and a method with no text of
 * its own, return `null`.
 */
export const getPaymentTiming = (
  payment:
    | null
    | undefined
    | {
        entries?:
          | null
          | readonly { method?: null | string; source?: null | string }[]
        status?: null | string
      },
): null | PaymentTiming => {
  if (payment?.status === 'processing') return 'bank-transfer'
  const paid = [...(payment?.entries ?? [])]
    .reverse()
    .find((entry) => entry.source === 'processor')
  return paid?.method === 'card' ||
    paid?.method === 'bank-transfer' ||
    paid?.method === 'paypal'
    ? paid.method
    : null
}
