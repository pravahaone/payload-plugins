import type Stripe from 'stripe'

import {
  createPayloadRequest,
  type Payload,
  type PayloadRequest,
} from 'payload'

import type { PaymentDispute } from '@pravahaone/payload-payment'
import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'
import { loggedError, stripeOf } from '@pravahaone/payload-payment/stripe'
import { idOf } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import type { CancelledMoney } from '../api/orders'
import { sendOrderUpdateEmail, type OrderUpdate } from '../email/order-updates'
import {
  sendStaffDisputeEmail,
  sendStaffOrderEmail,
  type StaffNotice,
} from '../email/staff-order'
import { deliveryPhrase, pickupLocationName } from '../lib/delivery'
import {
  cancellation,
  canPayAgain,
  captureBy,
  isPending,
  needsCapture,
  needsReminder,
  payAgainBy,
  reminderDates,
  type HoldState,
} from '../lib/hold'
import { totalOf } from '../lib/orders'
import { orderCurrencyOf, storeOptions } from '../options'
import { resolveBuyer } from '../server/buyer'
import { ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Order, Transaction } from '../types'
import { countRedemptions } from './coupon-hold'
import { orderNumberOf } from './lines'

/** The job that charges a hold nobody has reached, on the sixth day. */
export const CAPTURE_HOLD_TASK = 'storeCaptureHold'
/** The job that reminds staff of an order still pending. */
export const REMIND_STAFF_TASK = 'storeRemindStaff'
/** The job that cancels an order whose declined hold was not paid again. */
export const LAPSE_ORDER_TASK = 'storeCancelLapsedOrder'

/**
 * The Stripe client the hold uses: the payment plugin's adapter, read off
 * the instance. A property rather than an import so a test can stand in a
 * fake; no test calls Stripe.
 */
export const storeStripe: { client: (payload: Payload) => Stripe } = {
  client: (payload) => stripeOf(payload),
}

/** The order as the hold's rules read it. */
export const stateOf = (order: Order): HoldState => ({
  fulfillment: order.fulfillment?.status ?? 'pending',
  payment: order.payment?.status ?? 'authorized',
  status: order.status ?? 'processing',
})

const readOrder = (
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
 * One turn of an order, written once: its row is taken for a transaction
 * and read again, so Stripe's word, the sixth-day job and the customer's
 * cancel, arriving together, decide on what the other wrote (`lockRow`).
 * `turn` answers the order it wrote, or nothing when the turn was already
 * made. `tell` then mails about the order written, in the same write: the
 * mail waits on the mail queue, is sent once the write commits and tried
 * again while the provider fails, and is never sent for a rollback.
 */
export const turnOrder = async (
  payload: Payload,
  orderId: number | string,
  given: PayloadRequest | undefined,
  turn: (order: Order, req: PayloadRequest) => Promise<Order | null>,
  tell?: (order: Order, req: PayloadRequest) => Promise<void>,
): Promise<{ order: Order; req: PayloadRequest } | null> => {
  const req = given ?? (await createPayloadRequest({ payload }))
  const order = await withTransaction(req, async () => {
    await lockRow(req, { collection: ORDERS_SLUG, id: orderId })
    const written = await turn(await readOrder(payload, orderId, req), req)
    if (written && tell) await tell(written, req)
    return written
  })
  return order ? { order, req } : null
}

/**
 * Runs `tell` in a write of its own, for a mail no write of the order
 * carries: the mail waits on the mail queue as any other does.
 */
const inOwnWrite = async (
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
export const transactionOf = async (
  payload: Payload,
  order: Order,
): Promise<Transaction | undefined> => {
  const id = idOf((order.transactions ?? []).at(-1))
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

/** Returns an order's delivery in English: "Collect at North Branch". */
const staffDelivery = async (payload: Payload, order: Order): Promise<string> =>
  deliveryPhrase(order, await pickupLocationName(payload, order))

/**
 * Returns the addresses `notify.orders` names, each once. None is chosen by
 * where the order is collected: the store's staff work every location.
 */
export const staffFor = async (payload: Payload): Promise<string[]> => [
  ...new Set(
    (await storeOptions(payload).notify.orders({ payload })).filter(Boolean),
  ),
]

/**
 * Emails the customer about a change to their order. Given the database
 * transaction the change was made in, the email is queued in it and waits
 * for its commit; a failure there is thrown, since a queue that failed may
 * have broken the transaction, which then fails and is tried again. Outside
 * a transaction a failure is logged, never thrown.
 */
export const tellCustomer = async (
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
      currency: orderCurrencyOf(order, payload),
      customerEmail: buyer.email,
      customerLocale: buyer.locale,
      customerName: buyer.name,
      customerTimeZone: buyer.timeZone,
      orderUrl: buyer.orderUrl,
      orderNumber: orderNumberOf(order.id),
      payload,
      req,
      total: totalOf(order),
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
 * Mails staff about an order. Given a write, the mail is queued in it and
 * a failure is thrown, as for the customer's (`tellCustomer`); outside a
 * write a failure is logged, never thrown.
 */
export const tellStaff = async (
  payload: Payload,
  order: Order,
  notice: StaffNotice,
  req?: PayloadRequest,
): Promise<void> => {
  const joined = Boolean(req?.transactionID)
  try {
    await sendStaffOrderEmail({
      currency: orderCurrencyOf(order, payload),
      delivery: await staffDelivery(payload, order),
      note:
        notice.kind === 'placed' || notice.kind === 'placedUnpaid'
          ? order.note
          : null,
      notice,
      orderId: order.id,
      orderNumber: orderNumberOf(order.id),
      payload,
      recipients: await staffFor(payload),
      req,
      total: totalOf(order),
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
export const tellStaffOfDispute = async ({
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
    const found = await orderOfIntent(payload, paymentId, req)
    if (!found) return
    const { order } = found
    await sendStaffDisputeEmail({
      currency: orderCurrencyOf(order, payload),
      delivery: await staffDelivery(payload, order),
      dispute,
      inbox,
      orderId: order.id,
      orderNumber: orderNumberOf(order.id),
      payload,
      recipients: await staffFor(payload),
      req,
      step,
      total: totalOf(order),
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
export const scheduleHold = async (
  payload: Payload,
  order: Order,
  req?: PayloadRequest,
): Promise<void> => {
  const authorizedAt = order.payment?.authorizedAt ?? new Date().toISOString()
  await payload.jobs.queue({
    input: { orderId: String(order.id) },
    req,
    task: CAPTURE_HOLD_TASK,
    waitUntil: captureBy(authorizedAt),
    overrideAccess: true,
  } as never)
  for (const [index, at] of reminderDates(authorizedAt).entries()) {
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
    ...loggedError(error),
    msg: 'store: the hold declined at capture',
    orderId: String(order.id),
  })
  const deadline = payAgainBy(new Date())
  const notice = { kind: 'declined', payAgainBy: deadline } as const
  await turnOrder(
    payload,
    order.id,
    undefined,
    async (current, req) => {
      if (!needsCapture(stateOf(current))) return null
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
        task: LAPSE_ORDER_TASK,
        waitUntil: deadline,
        overrideAccess: true,
      } as never)
      return written
    },
    async (declined, req) => {
      await tellCustomer(payload, declined, notice, req)
      await tellStaff(payload, declined, notice, req)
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
  if (!needsCapture(stateOf(order))) return { outcome: 'skipped' }
  const transaction = await transactionOf(payload, order)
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
export const captureByJob = async (
  payload: Payload,
  orderId: string,
  req?: PayloadRequest,
): Promise<'captured' | 'declined' | 'skipped'> => {
  const order = await readOrder(payload, orderId)
  const result = await captureHold({ order, payload })
  if (result.outcome !== 'captured') return result.outcome
  // Stripe's webhook for the capture may have been recorded, and the
  // customer told, while it was made; staff are told either way.
  const paid = await turnOrder(
    payload,
    order.id,
    req,
    (current, req) =>
      needsCapture(stateOf(current))
        ? updateOrder(payload, current.id, { payment: result.payment }, req)
        : Promise.resolve(null),
    async (charged, req) => {
      await tellCustomer(payload, charged, { kind: 'charged' }, req)
      await tellStaff(payload, charged, { kind: 'captured' }, req)
    },
  )
  if (!paid) {
    await inOwnWrite(payload, req, (req) =>
      tellStaff(payload, order, { kind: 'captured' }, req),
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
  const order = await readOrder(payload, orderId)
  if (!needsReminder(stateOf(order))) return 'skipped'
  await inOwnWrite(payload, req, (req) =>
    tellStaff(
      payload,
      order,
      {
        captureBy: new Date(order.payment?.captureBy ?? captureBy(new Date())),
        day,
        kind: 'reminder',
      },
      req,
    ),
  )
  return 'reminded'
}

/**
 * Cancels an order whose declined hold was never paid again, for the lapse
 * job, and gives back the coupon uses it redeemed. Each payment opened to
 * pay it again is cancelled first, its Checkout session expired, so none
 * can be made after; one already made keeps the order, for its webhook to
 * record. A cancel Stripe refuses is thrown, and the retry reads again.
 */
export const lapseOrder = async (
  payload: Payload,
  orderId: string,
  req?: PayloadRequest,
): Promise<'lapsed' | 'skipped'> => {
  const order = await readOrder(payload, orderId)
  if (!canPayAgain(stateOf(order))) return 'skipped'
  const { docs: opened } = await payload.find({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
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
      if (intent.status === 'succeeded') return 'skipped'
      if (intent.status !== 'canceled') {
        await stripe.paymentIntents.cancel(intentId)
      }
    } else if (sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId)
      if (session.status === 'complete') return 'skipped'
      if (session.status === 'open') {
        await stripe.checkout.sessions.expire(sessionId)
      }
    } else {
      continue
    }
    await updateTransaction(payload, transaction.id, 'cancelled')
  }
  const lapsed = await turnOrder(
    payload,
    order.id,
    req,
    async (current, req) => {
      if (!canPayAgain(stateOf(current))) return null
      const written = await updateOrder(
        payload,
        current.id,
        { status: 'cancelled' },
        req,
      )
      await countRedemptions(req, current.lines, -1)
      return written
    },
    async (lapsed, req) => {
      await tellCustomer(payload, lapsed, { kind: 'lapsed' }, req)
      await tellStaff(payload, lapsed, { kind: 'lapsed' }, req)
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
  const plan = cancellation(stateOf(current))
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
  const transaction = await transactionOf(payload, current)
  if (plan !== 'unpaid') {
    const intentId = transaction?.stripe?.paymentIntentID
    if (!intentId) {
      throw refuse(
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
  await countRedemptions(req, current.lines, -1)
  return {
    money,
    payment: {
      ...current.payment,
      // The books export reads what went back.
      ...(money === 'refunded' ? { refundedAmount: totalOf(current) } : {}),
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
  await turnOrder(
    payload,
    order.id,
    req,
    async (current, req) => {
      const settled = await settleCancellation(payload, current, req)
      if (!settled) {
        throw refuse(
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
      await tellCustomer(payload, cancelled, { kind: 'cancelled', money }, req)
      await tellStaff(payload, cancelled, { kind: 'cancelled', money }, req)
    },
  )
  return money
}

/** The order an intent belongs to, through its transaction, or nothing when the intent is not the store's. */
export const orderOfIntent = async (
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
  const orderId = idOf(transaction?.order)
  if (!transaction || !orderId) return undefined
  return { order: await readOrder(payload, orderId, req), transaction }
}

/**
 * Stripe reports a hold captured from its dashboard, or by the job when
 * the webhook arrives first: the order is paid and the customer is told
 * once. A capture the order already knows about changes nothing.
 */
export const paidOnStripe = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<'paid' | 'skipped'> => {
  const { payload } = req
  const found = await orderOfIntent(payload, paymentIntentId)
  if (!found) return 'skipped'
  const paid = await turnOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      if (!needsCapture(stateOf(order))) return null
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
    (paid, req) => tellCustomer(payload, paid, { kind: 'charged' }, req),
  )
  return paid ? 'paid' : 'skipped'
}

/**
 * Records a hold Stripe reports cancelled, from its dashboard or by Stripe
 * itself when the seven days ran out: the order is cancelled and the
 * customer and staff told, unless the order already knew.
 */
export const releasedOnStripe = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<'released' | 'skipped'> => {
  const { payload } = req
  const found = await orderOfIntent(payload, paymentIntentId)
  if (!found) return 'skipped'
  const cancelled = await turnOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      const state = stateOf(order)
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
      await countRedemptions(req, order.lines, -1)
      return written
    },
    async (cancelled, req) => {
      const notice = { kind: 'cancelled', money: 'released' } as const
      await tellCustomer(payload, cancelled, notice, req)
      await tellStaff(payload, cancelled, notice, req)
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
export const refundedOnStripe = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<'refunded' | 'skipped'> => {
  const { payload } = req
  // Read in the request's transaction: a payment recorded in it is found.
  const found = await orderOfIntent(payload, paymentIntentId, req)
  if (!found) return 'skipped'
  const refunded = await turnOrder(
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
            refundedAmount: totalOf(order),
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
      tellCustomer(payload, refunded, { kind: 'refunded' }, req),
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
export const partRefundedOnStripe = async (
  req: PayloadRequest,
  paymentIntentId: string,
  refunded: number,
): Promise<'recorded' | 'skipped'> => {
  const { payload } = req
  const found = await orderOfIntent(payload, paymentIntentId, req)
  if (!found) return 'skipped'
  let added = 0
  const recorded = await turnOrder(
    payload,
    found.order.id,
    req,
    async (order) => {
      const status = order.payment?.status
      if (status !== 'paid' && status !== 'partiallyRefunded') return null
      const was = order.payment?.refundedAmount ?? 0
      const now = Math.min(Math.max(refunded, 0), totalOf(order))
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
      await tellCustomer(
        payload,
        recorded,
        { amount: added, kind: 'partRefunded' },
        req,
      )
    },
  )
  return recorded ? 'recorded' : 'skipped'
}
