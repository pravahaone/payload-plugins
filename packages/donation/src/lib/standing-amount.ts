/** A gift as its amount is read: what was charged, and what of it went back. */
type Charged = { amount: number; refundedAmount?: null | number }

/**
 * What of a gift stands: what was charged less what went back, never less
 * than nothing. A receipt, the annual letter and the page that verifies
 * them print this, so no two of them disagree after a part is refunded.
 */
export const standingAmountOf = (gift: Charged): number =>
  Math.max(0, gift.amount - (gift.refundedAmount ?? 0))
