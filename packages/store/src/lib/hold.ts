// The hold on the customer's card: when the job captures
// it, when staff are reminded, when a declined hold lapses, and who may do what.

const DAY = 24 * 60 * 60 * 1000

/** The plugin's name for the second payment method: paid when the order is collected. */
export const PICKUP_PAYMENT_METHOD = 'pickup'

// Inside every brand's seven-day customer-initiated hold, a day to retry.
const CAPTURE_DAY = 6

/** The days on which staff are reminded of an order still pending. */
const REMINDER_DAYS = [3, 5] as const

/** How long a customer has to pay again after a hold declined. */
const PAY_AGAIN_DAYS = 3

/** Where the money stands, as the order records it, in the order the states are reached. */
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

/** The moment the job captures a hold authorized at `authorizedAt`. */
export const captureBy = (authorizedAt: Date | string): Date =>
  new Date(new Date(authorizedAt).getTime() + CAPTURE_DAY * DAY)

/** The moments staff are reminded of an order authorized at `authorizedAt`. */
export const reminderDates = (authorizedAt: Date | string): Date[] =>
  REMINDER_DAYS.map(
    (day) => new Date(new Date(authorizedAt).getTime() + day * DAY),
  )

/** The last moment a declined hold may be paid again. */
export const payAgainBy = (declinedAt: Date | string): Date =>
  new Date(new Date(declinedAt).getTime() + PAY_AGAIN_DAYS * DAY)

export type HoldState = {
  fulfillment: 'collected' | 'pending' | 'ready' | 'shipped'
  payment: PaymentStatus
  status: 'cancelled' | 'completed' | 'processing' | 'refunded'
}

/** Whether the order is still in the store's hands: paid for or held, and not yet handed over, though it may be ready to collect. */
export const isPending = (order: HoldState): boolean =>
  order.status === 'processing' &&
  (order.fulfillment === 'pending' || order.fulfillment === 'ready')

/**
 * What cancelling does: release the hold, refund the money, end an order to
 * be paid at pickup, or nothing once shipped, collected, ended, declined or
 * partly refunded, which staff finish from the admin panel.
 */
export const cancellation = (
  order: HoldState,
): 'nothing' | 'refund' | 'release' | 'unpaid' => {
  if (!isPending(order)) return 'nothing'
  if (order.payment === 'due') return 'unpaid'
  if (order.payment === 'authorized') return 'release'
  if (order.payment === 'paid') return 'refund'
  return 'nothing'
}

/** Whether money is held on the card or taken, and not all given back: only then may the goods leave. */
export const holdsMoney = (payment: null | string | undefined): boolean =>
  payment === 'authorized' || tookMoney(payment)

/** Whether money was taken for the order and not all given back. */
export const tookMoney = (payment: null | string | undefined): boolean =>
  payment === 'paid' || payment === 'partiallyRefunded'

/** Whether the capture job, or staff fulfilling, has a hold to capture. */
export const needsCapture = (order: HoldState): boolean =>
  order.status === 'processing' && order.payment === 'authorized'

/** Whether staff should still be reminded of the order. */
export const needsReminder = (order: HoldState): boolean =>
  isPending(order) && order.payment !== 'failed' && order.payment !== 'due'

/** Whether the customer may pay again: the hold declined and nothing else has happened. */
export const canPayAgain = (order: HoldState): boolean =>
  isPending(order) && order.payment === 'failed'

/** Whether the time to pay again, `by`, has come: the lapse job may run from then on. */
export const payAgainOver = (
  by: Date | null | string | undefined,
  now: Date = new Date(),
): boolean => (by ? new Date(by).getTime() <= now.getTime() : false)
