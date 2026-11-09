/**
 * How a coupon takes its discount: a percentage of the subtotal, or a fixed
 * amount off it.
 */
export const COUPON_KINDS = ['percent', 'fixed'] as const
export type CouponKind = (typeof COUPON_KINDS)[number]
