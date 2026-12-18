import type Stripe from 'stripe'

import {
  createPayloadRequest,
  type Payload,
  type PayloadRequest,
} from 'payload'

import type { PaymentDispute } from '@pravahaone/payload-payment'
import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'
import {
  sanitizeError,
  getStripeClient,
} from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'
import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import type { CancelledMoney } from '../api/orders'
import { sendOrderUpdateEmail, type OrderUpdate } from '../email/order-updates'
import {
  sendStaffDisputeEmail,
  sendStaffOrderEmail,
  type StaffNotice,
} from '../email/staff-order'
import { formatDelivery, getPickupLocationName } from '../lib/delivery'
import {
  getCancellationAction,
  canPayAgain,
  getCaptureDate,
  isPending,
  needsCapture,
  needsReminder,
  getPayAgainDeadline,
  getReminderDates,
  type HoldState,
} from '../lib/hold'
import { getTotal } from '../lib/orders'
import { getOrderCurrency, getStoreOptions } from '../options'
import { resolveBuyer } from '../server/buyer'
import { ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Order, Transaction } from '../types'
import { recordCouponRedemptions } from './coupon-hold'
import { formatOrderNumber } from './lines'

/** The job that charges a hold still pending, on the sixth day. */
export const CAPTURE_HOLD_TASK = 'storeCaptureHold'
/** The job that reminds staff of an order still pending. */
export const REMIND_STAFF_TASK = 'storeRemindStaff'
/** The job that cancels an order whose declined hold was not paid again. */
export const CANCEL_LAPSED_ORDER_TASK = 'storeCancelLapsedOrder'

/**
 * The Stripe client the hold uses: the payment plugin's adapter, read off
 * the instance. A property rather than an import so a test can stand in a
 * fake; no test calls Stripe.
 */
export const storeStripe: { client: (payload: Payload) => Stripe } = {
  client: (payload) => getStripeClient(payload),
}

/** Returns the order's state as the hold's rules read it. */
export const getState = (order: Order): HoldState => ({
  fulfillment: order.fulfillment?.status ?? 'pending',
  payment: order.payment?.status ?? 'authorized',
  status: order.status ?? 'processing',
})

const getOrder = (
  payload: Payload,
  id: number | string,
  req?: PayloadRequest,
) =>
  payload.findByID({
    collection: ORDERS_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    req,
  }) as Promise<Order>

/**
 * Changes an order once: the order is locked for a database transaction
 * (`lockRow`) and read again, so Stripe's webhook, the sixth-day job and the
 * customer's cancel, arriving together, each decide on what the other wrote.
 * `turn` returns the order it wrote, or null when the change was already
 * made. `tell` then emails about the order written, in the same transaction:
 * the email waits on the mail queue, is sent once the transaction commits
 * and retried while the provider fails, and is never sent for a rollback.
 */
export const transitionOrder = async (
  payload: Payload,
  orderId: number | string,
  given: PayloadRequest | undefined,
  turn: (order: Order, req: PayloadRequest) => Promise<Order | null>,
  tell?: (order: Order, req: PayloadRequest) => Promise<void>,
): Promise<{ order: Order; req: PayloadRequest } | null> => {
  const req = given ?? (await createPayloadRequest({ payload }))
  const order = await withTransaction(req, async () => {
    await lockRow(req, { collection: ORDERS_SLUG, id: orderId })
    const written = await turn(await getOrder(payload, orderId, req), req)
    if (written && tell) await tell(written, req)
    return written
  })
  return order ? { order, req } : null
}

/**
 * Runs `tell` in a database transaction of its own, for an email no change
 * of the order carries: the email waits on the mail queue as any other does.
 */
const runInOwnTransaction = async (
  payload: Payload,
  given: PayloadRequest | undefined,
  tell: (req: PayloadRequest) => Promise<void>,
): Promise<void> => {
  const req = given ?? (await createPayloadRequest({ payload }))
  await withTransaction(req, () => tell(req))
}

/**
 * Returns the transaction paying an order: the last one, since paying again
 * adds another.
 */
export const getTransaction = async (
  payload: Payload,
  order: Order,
): Promise<Transaction | undefined> => {
  const id = getId((order.transactions ?? []).at(-1))
  if (!id) return undefined
  return payload
    .findByID({
      collection: TRANSACTIONS_SLUG,
      depth: 0,
      disableErrors: true,
      id,
      overrideAccess: true,
    })
    .catch(() => null)
    .then((doc) => (doc as Transaction | null) ?? undefined)
}

const updateOrder = (
  payload: Payload,
  id: number | string,
  data: Record<string, unknown>,
  req?: PayloadRequest,
) =>
  payload.update({
    collection: ORDERS_SLUG,
    data,
    id,
    overrideAccess: true,
    req,
  }) as Promise<Order>

const updateTransaction = (
  payload: Payload,
  id: number | string | undefined,
  status: Transaction['status'],
  req?: PayloadRequest,
) =>
  id
    ? payload.update({
        collection: TRANSACTIONS_SLUG,
        data: { status },
        depth: 0,
        id,
        overrideAccess: true,
        req,
      })
    : Promise.resolve(null)

/**
 * Returns an order's delivery in English: "Collect at North Branch", read in
 * the request's transaction where there is one.
 */
const staffDelivery = async (
  payload: Payload,
  order: Order,
  req?: PayloadRequest,
): Promise<string> =>
  formatDelivery(order, await getPickupLocationName(payload, order, req))

/**
 * Returns the addresses `notify.orders` names, each once. None is chosen by
 * where the order is collected: the store's staff work every location.
 * Given the request, the host reads in its transaction, so a read made
 * while the transaction holds a row takes no second connection.
 */
export const getStaffRecipients = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<string[]> => [
  ...new Set(
    (await getStoreOptions(payload).notify.orders({ payload, req })).filter(
      Boolean,
    ),
  ),
]

/**
 * Emails the customer about a change to their order. Given the database
 * transaction the change was made in, the email is queued in it and waits
 * for its commit; a failure there is thrown, since a queue that failed may
 * have broken the transaction, which then fails and is tried again. Outside
 * a transaction a failure is logged, never thrown.
 */
export const sendOrderUpdate = async (
  payload: Payload,
  order: Order,
  update: OrderUpdate,
  req?: PayloadRequest,
): Promise<void> => {
  const joined = Boolean(req?.transactionID)
  try {
    const buyer = await resolveBuyer(payload, order)
    if (!buyer) return
    await sendOrderUpdateEmail({
      currency: getOrderCurrency(order, payload),
      customerEmail: buyer.email,
      customerLocale: buyer.locale,
      customerName: buyer.name,
      customerTimezone: buyer.timezone,
      orderUrl: buyer.orderUrl,
      orderNumber: formatOrderNumber(order.id),
      payload,
      req,
      total: getTotal(order),
      update,
    })
  } catch (error) {
    if (joined) throw error
    payload.logger.error({
      err: error,
      msg: 'store: customer order mail failed',
      orderId: String(order.id),
    })
  }
}

/**
 * Emails staff about an order. Given a database transaction, the email is
 * queued in it and a failure is thrown, as for the customer's
 * (`sendOrderUpdate`); outside one a failure is logged, never thrown.
 */
export const sendStaffUpdate = async (
  payload: Payload,
  order: Order,
  notice: StaffNotice,
  req?: PayloadRequest,
): Promise<void> => {
  const joined = Boolean(req?.transactionID)
  try {
    await sendStaffOrderEmail({
      currency: getOrderCurrency(order, payload),
      delivery: await staffDelivery(payload, order, req),
      note:
        notice.kind === 'placed' || notice.kind === 'placedUnpaid'
          ? order.note
          : null,
      notice,
      orderId: order.id,
      orderNumber: formatOrderNumber(order.id),
      payload,
      recipients: await getStaffRecipients(payload, req),
      req,
      total: getTotal(order),
    })
  } catch (error) {
    if (joined) throw error
    payload.logger.error({
      err: error,
      msg: 'store: staff order mail failed',
      orderId: String(order.id),
    })
  }
}

/**
 * Tells staff of a dispute of the payment behind an order, opened or
 * settled; the order is not changed. In a database transaction of its own,
 * or the one the dispute was raised in, so the email waits on the mail queue
 * for its commit. A failure is logged, never thrown: the payments inbox already
 * holds the dispute, and Stripe is answered all the same.
 */
export const sendStaffDisputeNotice = async ({
  dispute,
  inbox,
  paymentId,
  req,
  step,
}: {
  dispute: PaymentDispute
  inbox: number | string
  paymentId: string
  req: PayloadRequest
  step: 'created' | 'lost' | 'won'
}): Promise<void> => {
  const { payload } = req
  await withTransaction(req, async () => {
    // Read in the request's transaction: an order recorded in it is found.
    const found = await getOrderForIntent(payload, paymentId, req)
    if (!found) return
    const { order } = found
    await sendStaffDisputeEmail({
      currency: getOrderCurrency(order, payload),
      delivery: await staffDelivery(payload, order, req),
      dispute,
      inbox,
      orderId: order.id,
      orderNumber: formatOrderNumber(order.id),
      payload,
      recipients: await getStaffRecipients(payload, req),
      req,
      step,
      total: getTotal(order),
    })
  }).catch((error: unknown) => {
    payload.logger.error({
      err: error,
      msg: 'store: the notice to staff of a dispute was not sent',
      paymentId,
      reference: dispute.id,
    })
  })
}

/**
 * Queues the jobs a hold needs once the order is recorded: the sixth-day
 * capture and the reminders on the third and fifth days. Each job reads
 * the order when it runs and does nothing when the order has moved on.
 */
export const queueHoldJobs = async (
  payload: Payload,
  order: Order,
  req?: PayloadRequest,
): Promise<void> => {
  const authorizedAt = order.payment?.authorizedAt ?? new Date().toISOString()
  await payload.jobs.queue({
    input: { orderId: String(order.id) },
    req,
    task: CAPTURE_HOLD_TASK,
    waitUntil: getCaptureDate(authorizedAt),
    overrideAccess: true,
  } as never)
  for (const [index, at] of getReminderDates(authorizedAt).entries()) {
    await payload.jobs.queue({
      input: { day: [3, 5][index], orderId: String(order.id) },
      req,
      task: REMIND_STAFF_TASK,
      waitUntil: at,
      overrideAccess: true,
    } as never)
  }
}

/**
 * Records a hold declined at capture: the order is unpaid and must not
 * ship; the customer is given a deadline to pay again and staff are told, in
 * the same database transaction; a job cancels the order at the deadline if
 * nobody has paid. Recorded once: of the job and a staff save that both meet
 * the decline, one finds the order already failed.
 */
const recordDecline = async (
  payload: Payload,
  order: Order,
  transaction: Transaction | undefined,
  error: unknown,
): Promise<void> => {
  payload.logger.warn({
    ...sanitizeError(error),
    msg: 'store: the hold declined at capture',
    orderId: String(order.id),
  })
  const deadline = getPayAgainDeadline(new Date())
  const notice = { kind: 'declined', payAgainBy: deadline } as const
  await transitionOrder(
    payload,
    order.id,
    undefined,
    async (current, req) => {
      if (!needsCapture(getState(current))) return null
      const written = await updateOrder(
        payload,
        current.id,
        {
          payment: {
            ...current.payment,
            payAgainBy: deadline.toISOString(),
            status: 'failed',
          },
        },
        req,
      )
      await updateTransaction(payload, transaction?.id, 'failed', req)
      await payload.jobs.queue({
        input: { orderId: String(order.id) },
        req,
        task: CANCEL_LAPSED_ORDER_TASK,
        waitUntil: deadline,
        overrideAccess: true,
      } as never)
      return written
    },
    async (declined, req) => {
      await sendOrderUpdate(payload, declined, notice, req)
      await sendStaffUpdate(payload, declined, notice, req)
    },
  )
}

/**
 * Captures the hold behind an order, once: by staff marking it shipped or
 * collected, or by the job on the sixth day. Idempotent on the order, so
 * the two never charge twice. Returns the payment fields to record, or
 * that the hold declined (already recorded, with everyone told), or that
 * there was nothing to capture. Any other failure is thrown.
 */
export const captureHold = async ({
  order,
  payload,
}: {
  order: Order
  payload: Payload
}): Promise<
  | { outcome: 'captured'; payment: NonNullable<Order['payment']> }
  | { outcome: 'declined' | 'skipped' }
> => {
  if (!needsCapture(getState(order))) return { outcome: 'skipped' }
  const transaction = await getTransaction(payload, order)
  const intentId = transaction?.stripe?.paymentIntentID
  if (!intentId) return { outcome: 'skipped' }
  const stripe = storeStripe.client(payload)
  let captured: Stripe.PaymentIntent
  try {
    captured = await stripe.paymentIntents.capture(
      intentId,
      {},
      { idempotencyKey: `capture-order-${order.id}` },
    )
  } catch (error) {
    if ((error as { type?: string })?.type === 'StripeCardError') {
      await recordDecline(payload, order, transaction, error)
      return { outcome: 'declined' }
    }
    // Only the card's refusal is a decline. A timeout, a Stripe 5xx or a
    // rate limit may have taken the money, as may an earlier try whose save
    // then failed: the PaymentIntent says which. Taken, the order catches up;
    // not, it is thrown, for the job to retry and the staff save to refuse.
    const intent = await stripe.paymentIntents
      .retrieve(intentId)
      .catch(() => null)
    if (intent?.status !== 'succeeded') throw error
    captured = intent
  }
  if (captured.status !== 'succeeded') {
    throw new Error(`capture ended in status ${captured.status}`)
  }
  await updateTransaction(payload, transaction?.id, 'succeeded')
  return {
    outcome: 'captured',
    payment: {
      ...order.payment,
      paidAt: new Date().toISOString(),
      status: 'paid',
    },
  }
}

/**
 * Charges a hold still pending, for the sixth-day job, and tells the
 * customer and staff.
 */
export const captureHoldFromJob = async (
  payload: Payload,
  orderId: string,
  req?: PayloadRequest,
): Promise<'captured' | 'declined' | 'skipped'> => {
  const order = await getOrder(payload, orderId)
  const result = await captureHold({ order, payload })
  if (result.outcome !== 'captured') return result.outcome
  // Stripe's webhook for the capture may have been recorded, and the
  // customer told, while it was made; staff are told either way.
  const paid = await transitionOrder(
    payload,
    order.id,
    req,
    (current, req) =>
      needsCapture(getState(current))
        ? updateOrder(payload, current.id, { payment: result.payment }, req)
        : Promise.resolve(null),
    async (charged, req) => {
      await sendOrderUpdate(payload, charged, { kind: 'charged' }, req)
      await sendStaffUpdate(payload, charged, { kind: 'captured' }, req)
    },
  )
  if (!paid) {
    await runInOwnTransaction(payload, req, (req) =>
      sendStaffUpdate(payload, order, { kind: 'captured' }, req),
    )
  }
  return 'captured'
}

/**
 * Reminds staff of an order still pending, for the reminder job, in a
 * database transaction of its own so the email waits on the mail queue.
 */
export const remindStaff = async (
  payload: Payload,
  orderId: string,
  day: number,
  req?: PayloadRequest,
): Promise<'reminded' | 'skipped'> => {
  const order = await getOrder(payload, orderId)
  if (!needsReminder(getState(order))) return 'skipped'
  await runInOwnTransaction(payload, req, (req) =>
    sendStaffUpdate(
      payload,
      order,
      {
        captureBy: new Date(
          order.payment?.captureBy ?? getCaptureDate(new Date()),
        ),
        day,
        kind: 'reminder',
      },
      req,
    ),
  )
  return 'reminded'
}

/**
 * Cancels each payment opened to pay a declined order again, its Checkout
 * session expired, so none can be made after, and marks its transaction
 * cancelled. Returns false, at once, where one was already made: the order
 * is then its webhook's to record. A cancel Stripe refuses is thrown.
 */
export const closePayAgainPayments = async (
  payload: Payload,
  order: Order,
  req?: PayloadRequest,
): Promise<boolean> => {
  const { docs: opened } = await payload.find({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [{ order: { equals: order.id } }, { status: { equals: 'pending' } }],
    },
  })
  const stripe = storeStripe.client(payload)
  for (const transaction of opened as Transaction[]) {
    const intentId = transaction.stripe?.paymentIntentID
    const sessionId = transaction.stripe?.checkoutSessionID
    if (intentId) {
      const intent = await stripe.paymentIntents.retrieve(intentId)
      if (intent.status === 'succeeded') return false
      if (intent.status !== 'canceled') {
        await stripe.paymentIntents.cancel(intentId)
      }
    } else if (sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId)
      if (session.status === 'complete') return false
      if (session.status === 'open') {
        await stripe.checkout.sessions.expire(sessionId)
      }
    } else {
      continue
    }
    await updateTransaction(payload, transaction.id, 'cancelled', req)
  }
  return true
}

/**
 * Cancels an order whose declined hold was never paid again, for the lapse
 * job, and gives back the coupon uses it redeemed. Its payments opened to
 * pay again are closed first (`closePayAgainPayments`); one already made
 * keeps the order, for its webhook to record. A cancel Stripe refuses is
 * thrown, and the retry reads again.
 */
export const cancelLapsedOrder = async (
  payload: Payload,
  orderId: string,
  req?: PayloadRequest,
): Promise<'lapsed' | 'skipped'> => {
  const order = await getOrder(payload, orderId)
  if (!canPayAgain(getState(order))) return 'skipped'
  if (!(await closePayAgainPayments(payload, order))) return 'skipped'
  const lapsed = await transitionOrder(
    payload,
    order.id,
    req,
    async (current, req) => {
      if (!canPayAgain(getState(current))) return null
      const written = await updateOrder(
        payload,
        current.id,
        { status: 'cancelled' },
        req,
      )
      await recordCouponRedemptions(req, current.lines, -1)
      return written
    },
    async (lapsed, req) => {
      await sendOrderUpdate(payload, lapsed, { kind: 'lapsed' }, req)
      await sendStaffUpdate(payload, lapsed, { kind: 'lapsed' }, req)
    },
  )
  return lapsed ? 'lapsed' : 'skipped'
}

/**
 * Settles the money of a pending order being cancelled, inside the caller's
 * transaction: releases its hold or refunds its charge through Stripe,
 * marks its transaction, and gives its coupon uses back. Returns what
 * became of the money and the payment to write, or null where `plan` moves
 * no money and the order is not to be cancelled here.
 */
export const settleCancellation = async (
  payload: Payload,
  current: Order,
  req: PayloadRequest,
): Promise<null | { money: CancelledMoney; payment: Order['payment'] }> => {
  const plan = getCancellationAction(getState(current))
  // Money taken toward an order paid at pickup, or reported sent ahead, is a
  // person's to give back: such an order is not cancelled here.
  if (
    plan === 'nothing' ||
    (plan === 'unpaid' &&
      (sumPaymentEntries(current.payment?.entries) > 0 ||
        Boolean(current.payment?.report)))
  ) {
    return null
  }
  const transaction = await getTransaction(payload, current)
  if (plan !== 'unpaid') {
    const intentId = transaction?.stripe?.paymentIntentID
    if (!intentId) {
      throw createRefusalError(
        409,
        'store.refusals.noPaymentToReturn',
        'This order has no payment to return.',
      )
    }
    const stripe = storeStripe.client(payload)
    if (plan === 'release') {
      await stripe.paymentIntents.cancel(intentId, {
        cancellation_reason: 'requested_by_customer',
      })
    } else {
      await stripe.refunds.create(
        { payment_intent: intentId, reason: 'requested_by_customer' },
        { idempotencyKey: `refund-order-${current.id}` },
      )
    }
  }
  const money: CancelledMoney =
    plan === 'unpaid' ? 'none' : plan === 'release' ? 'released' : 'refunded'
  await updateTransaction(
    payload,
    transaction?.id,
    plan === 'refund' ? 'refunded' : 'cancelled',
    req,
  )
  await recordCouponRedemptions(req, current.lines, -1)
  return {
    money,
    payment: {
      ...current.payment,
      // The books export reads what went back.
      ...(money === 'refunded' ? { refundedAmount: getTotal(current) } : {}),
      status: money === 'none' ? 'released' : money,
    } as Order['payment'],
  }
}

/**
 * Cancels a pending order at its customer's word (`settleCancellation`),
 * and tells the customer and staff. Refused once the order has shipped,
 * been collected, or has money taken that a person must give back.
 */
export const cancelOrder = async ({
  order,
  payload,
  req,
}: {
  order: Order
  payload: Payload
  req?: PayloadRequest
}): Promise<CancelledMoney> => {
  let money: CancelledMoney = 'none'
  await transitionOrder(
    payload,
    order.id,
    req,
    async (current, req) => {
      const settled = await settleCancellation(payload, current, req)
      if (!settled) {
        throw createRefusalError(
          409,
          'store.refusals.cannotCancelHere',
          'This order can no longer be cancelled here.',
        )
      }
      money = settled.money
      return updateOrder(
        payload,
        current.id,
        { payment: settled.payment, status: 'cancelled' },
        req,
      )
    },
    async (cancelled, req) => {
      await sendOrderUpdate(
        payload,
        cancelled,
        { kind: 'cancelled', money },
        req,
      )
      await sendStaffUpdate(
        payload,
        cancelled,
        { kind: 'cancelled', money },
        req,
      )
    },
  )
  return money
}

/**
 * Returns the order a PaymentIntent belongs to, through its transaction, or
 * undefined when the PaymentIntent is not the store's.
 */
export const getOrderForIntent = async (
  payload: Payload,
  paymentIntentId: string,
  req?: PayloadRequest,
): Promise<{ order: Order; transaction: Transaction } | undefined> => {
  const transaction = (await payload.findOne({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    where: { 'stripe.paymentIntentID': { equals: paymentIntentId } },
  })) as Transaction | null
  const orderId = getId(transaction?.order)
  if (!transaction || !orderId) return undefined
  return { order: await getOrder(payload, orderId, req), transaction }
}

/**
 * Records a hold Stripe reports captured, from its dashboard or by the job
 * when the webhook arrives first: the order is paid and the customer is
 * told once. A capture the order already knows about changes nothing.
 */
export const handleStripeCapture = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<'paid' | 'skipped'> => {
  const { payload } = req
  const found = await getOrderForIntent(payload, paymentIntentId)
  if (!found) return 'skipped'
  const paid = await transitionOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      if (!needsCapture(getState(order))) return null
      const written = await updateOrder(
        payload,
        order.id,
        {
          payment: {
            ...order.payment,
            paidAt: new Date().toISOString(),
            status: 'paid',
          },
        },
        req,
      )
      await updateTransaction(payload, found.transaction.id, 'succeeded', req)
      return written
    },
    (paid, req) => sendOrderUpdate(payload, paid, { kind: 'charged' }, req),
  )
  return paid ? 'paid' : 'skipped'
}

/**
 * Records a hold Stripe reports cancelled, from its dashboard or by Stripe
 * itself when the seven days ran out: the order is cancelled and the
 * customer and staff told, unless the order already knew.
 */
export const handleStripeRelease = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<'released' | 'skipped'> => {
  const { payload } = req
  const found = await getOrderForIntent(payload, paymentIntentId)
  if (!found) return 'skipped'
  const cancelled = await transitionOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      const state = getState(order)
      if (!isPending(state) || state.payment !== 'authorized') return null
      const written = await updateOrder(
        payload,
        order.id,
        {
          payment: { ...order.payment, status: 'released' },
          status: 'cancelled',
        },
        req,
      )
      await updateTransaction(payload, found.transaction.id, 'cancelled', req)
      await recordCouponRedemptions(req, order.lines, -1)
      return written
    },
    async (cancelled, req) => {
      const notice = { kind: 'cancelled', money: 'released' } as const
      await sendOrderUpdate(payload, cancelled, notice, req)
      await sendStaffUpdate(payload, cancelled, notice, req)
    },
  )
  return cancelled ? 'released' : 'skipped'
}

/**
 * Records a whole refund Stripe reports, from its dashboard or by the
 * customer's cancel when the webhook arrives after: the order and its
 * transaction are marked and the customer told, unless the order already
 * knew.
 */
export const handleStripeRefund = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<'refunded' | 'skipped'> => {
  const { payload } = req
  // Read in the request's transaction: a payment recorded in it is found.
  const found = await getOrderForIntent(payload, paymentIntentId, req)
  if (!found) return 'skipped'
  const refunded = await transitionOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      if (order.payment?.status === 'refunded') return null
      const written = await updateOrder(
        payload,
        order.id,
        {
          payment: {
            ...order.payment,
            refundedAmount: getTotal(order),
            status: 'refunded',
          },
          status: order.status === 'cancelled' ? 'cancelled' : 'refunded',
        },
        req,
      )
      await updateTransaction(payload, found.transaction.id, 'refunded', req)
      return written
    },
    (refunded, req) =>
      sendOrderUpdate(payload, refunded, { kind: 'refunded' }, req),
  )
  return refunded ? 'refunded' : 'skipped'
}

/**
 * Records a partial refund Stripe reports, from the admin panel's refund or
 * its own dashboard: the order records what has gone back in
 * all (`refunded`, Stripe's count now, which a failed refund lowers) and
 * is partially refunded while any has, and the customer is told of what
 * was added. A count the order already holds changes nothing.
 */
export const handleStripePartialRefund = async (
  req: PayloadRequest,
  paymentIntentId: string,
  refunded: number,
): Promise<'recorded' | 'skipped'> => {
  const { payload } = req
  const found = await getOrderForIntent(payload, paymentIntentId, req)
  if (!found) return 'skipped'
  let added = 0
  const recorded = await transitionOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      const status = order.payment?.status
      if (status !== 'paid' && status !== 'partiallyRefunded') return null
      const was = order.payment?.refundedAmount ?? 0
      const now = Math.min(Math.max(refunded, 0), getTotal(order))
      if (now === was) return null
      added = now - was
      return updateOrder(
        payload,
        order.id,
        {
          payment: {
            ...order.payment,
            refundedAmount: now,
            status: now > 0 ? 'partiallyRefunded' : 'paid',
          },
        },
        req,
      )
    },
    async (recorded, req) => {
      if (added <= 0) return
      await sendOrderUpdate(
        payload,
        recorded,
        { amount: added, kind: 'partRefunded' },
        req,
      )
    },
  )
  return recorded ? 'recorded' : 'skipped'
}
