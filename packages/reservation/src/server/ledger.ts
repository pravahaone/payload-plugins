import {
  normalizePaymentEntries,
  type PaymentEntry,
} from '@pravahaone/payload-payment/lib'

/**
 * Returns a booking's payment entries with one more, ready to be written: an
 * array field is replaced whole on update, so the existing entries go back with
 * the new one. The amount paid and the status follow from the save.
 */
export const addPaymentEntry = (
  payment: { entries?: null | PaymentEntry[] } | null | undefined,
  entry: Omit<PaymentEntry, 'id'>,
): PaymentEntry[] => [...normalizePaymentEntries(payment?.entries), entry]
