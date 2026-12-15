const DAY = 24 * 60 * 60 * 1000

/** The name of the plugin's payment method for paying on collection. */
export const PICKUP_PAYMENT_METHOD = 'pickup'

// Inside every card brand's seven-day hold, with a day left to retry.
const CAPTURE_DAY = 6

/** The days on which staff are reminded of an order still pending. */
const REMINDER_DAYS = [3, 5] as const

/** How long a customer has to pay again after a hold declined. */
const PAY_AGAIN_DAYS = 3

/** The payment statuses an order records, in the order they are reached. */
export const PAYMENT_STATUSES = [
  'due',
  'authorized',
  'paid',
  'partiallyRefunded',
  'failed',
  'released',
  'refunded',
] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

/** Returns the moment the job captures a hold authorized at `authorizedAt`. */
export const getCaptureDate = (authorizedAt: Date | string): Date =>
  new Date(new Date(authorizedAt).getTime() + CAPTURE_DAY * DAY)

/** Returns the moments staff are reminded of an order authorized then. */
export const getReminderDates = (authorizedAt: Date | string): Date[] =>
  REMINDER_DAYS.map(
    (day) => new Date(new Date(authorizedAt).getTime() + day * DAY),
  )

/** Returns the last moment a declined hold may be paid again. */
export const getPayAgainDeadline = (declinedAt: Date | string): Date =>
  new Date(new Date(declinedAt).getTime() + PAY_AGAIN_DAYS * DAY)

export type HoldState = {
  fulfillment: 'collected' | 'pending' | 'ready' | 'shipped'
  payment: PaymentStatus
  status: 'cancelled' | 'completed' | 'processing' | 'refunded'
}

/** Returns whether the order is processing and not yet handed over. */
export const isPending = (order: HoldState): boolean =>
  order.status === 'processing' &&
  (order.fulfillment === 'pending' || order.fulfillment === 'ready')

/**
 * Returns what cancelling does: release, refund, end an unpaid pickup order,
 * or nothing once handed over, ended, declined or partly refunded.
 */
export const getCancellationAction = (
  order: HoldState,
): 'nothing' | 'refund' | 'release' | 'unpaid' => {
  if (!isPending(order)) return 'nothing'
  if (order.payment === 'due') return 'unpaid'
  if (order.payment === 'authorized') return 'release'
  if (order.payment === 'paid') return 'refund'
  return 'nothing'
}

/** Returns whether money is held or taken and not all given back. */
export const isMoneyHeld = (payment: null | string | undefined): boolean =>
  payment === 'authorized' || isMoneyTaken(payment)

/** Returns whether money was taken for the order and not all given back. */
export const isMoneyTaken = (payment: null | string | undefined): boolean =>
  payment === 'paid' || payment === 'partiallyRefunded'

/** Returns whether the job, or staff fulfilling, has a hold to capture. */
export const needsCapture = (order: HoldState): boolean =>
  order.status === 'processing' && order.payment === 'authorized'

/** Returns whether staff should still be reminded of the order. */
export const needsReminder = (order: HoldState): boolean =>
  isPending(order) && order.payment !== 'failed' && order.payment !== 'due'

/** Returns whether the customer may pay again: only after a declined hold. */
export const canPayAgain = (order: HoldState): boolean =>
  isPending(order) && order.payment === 'failed'

/** Returns whether the time to pay again, `by`, has come. */
export const isPayAgainOver = (
  by: Date | null | string | undefined,
  now: Date = new Date(),
): boolean => (by ? new Date(by).getTime() <= now.getTime() : false)
