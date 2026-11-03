/**
 * The 8 statuses `RecurringDonations.status` accepts (see
 * `collections/recurring-donations.ts`): deliberately mirrors
 * Stripe's own `Subscription.Status` values 1:1 rather than reinterpreting
 * them (see that field's own `admin.description`).
 *
 * Stripe's own type for this field is wider: `Subscription.Status` is these
 * 8 literals unioned with an `OtherString` escape hatch, Stripe's SDK
 * convention for a field it may add values to later without a breaking
 * change. This is the guard that keeps a `req.payload.update` from ever
 * attempting to write a status Payload's own `select` field doesn't accept
 * (mirrors `isDonationCurrency`'s pattern for the same class of problem).
 */
const RECURRING_DONATION_STATUSES = [
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'canceled',
  'incomplete',
  'incomplete_expired',
  'paused',
] as const

export type RecurringDonationStatus =
  (typeof RECURRING_DONATION_STATUSES)[number]

export function isRecurringDonationStatus(
  value: unknown,
): value is RecurringDonationStatus {
  return (
    typeof value === 'string' &&
    (RECURRING_DONATION_STATUSES as readonly string[]).includes(value)
  )
}

/**
 * The statuses a subscription never leaves, as Stripe documents them: the
 * processor charges nothing more. Every other status is a recurring donation
 * still running, a failed or paused one included, which Stripe may yet charge.
 */
export const ENDED_RECURRING_DONATION_STATUSES = [
  'canceled',
  'incomplete_expired',
] as const satisfies readonly RecurringDonationStatus[]

/**
 * Whether the processor may still charge a recurring donation: not ended,
 * and its cancelling not asked. One the donor cancelled keeps its status
 * until the period it paid for runs out, with the day it was asked.
 */
export const isRecurringDonationRunning = (recurring: {
  canceledAt?: null | string
  status: string
}): boolean =>
  !recurring.canceledAt &&
  !(ENDED_RECURRING_DONATION_STATUSES as readonly string[]).includes(
    recurring.status,
  )
