/**
 * The statuses `RecurringDonations.status` accepts: Stripe's
 * `Subscription.Status` values one for one. Stripe's type adds any string,
 * so the guard below keeps an update from writing one the select refuses.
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

/** The statuses a subscription never leaves; Stripe charges nothing more. */
export const ENDED_RECURRING_DONATION_STATUSES = [
  'canceled',
  'incomplete_expired',
] as const satisfies readonly RecurringDonationStatus[]

/**
 * Returns whether Stripe may still charge a recurring donation: its status has
 * not ended and no cancellation was asked (a cancelled subscription keeps its
 * status until the period ends).
 */
export const isRecurringDonationRunning = (recurring: {
  canceledAt?: null | string
  status: string
}): boolean =>
  !recurring.canceledAt &&
  !(ENDED_RECURRING_DONATION_STATUSES as readonly string[]).includes(
    recurring.status,
  )
