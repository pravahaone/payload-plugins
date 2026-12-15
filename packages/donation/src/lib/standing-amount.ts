/** A donation's amount charged, and the part of it refunded. */
type Charged = { amount: number; refundedAmount?: null | number }

/**
 * Returns a donation's amount less what was refunded, never below zero.
 * Receipts, annual letters and the page that verifies them print this, so
 * they agree after a partial refund.
 */
export const getNetAmount = (donation: Charged): number =>
  Math.max(0, donation.amount - (donation.refundedAmount ?? 0))
