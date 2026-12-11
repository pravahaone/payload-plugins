import type Stripe from 'stripe'

import {
  createPayloadRequest,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'
import { stripeOf } from '@pravahaone/payload-payment/stripe'
import { idOf } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import type { CancelledMoney } from '../api/orders'
import { sendOrderUpdateEmail, type OrderUpdate } from '../email/order-updates'
import { sendStaffOrderEmail, type StaffNotice } from '../email/staff-order'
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
import { orderCurrencyOf, storeOptions } from '../options'
import { resolveBuyer } from '../server/buyer'
import { LOCATIONS_SLUG, ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Order, Transaction } from '../types'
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
 * made; the caller mails after this returns, on the request it answers,
 * so a mail waits for the commit.
 */
const turnOrder = async (
  payload: Payload,
  orderId: number | string,
  given: PayloadRequest | undefined,
  turn: (order: Order, req: PayloadRequest) => Promise<Order | null>,
): Promise<{ order: Order; req: PayloadRequest } | null> => {
  const req = given ?? (await createPayloadRequest({ payload }))
  const order = await withTransaction(req, async () => {
    await lockRow(req, { collection: ORDERS_SLUG, id: orderId })
    return turn(await readOrder(payload, orderId, req), req)
  })
  return order ? { order, req } : null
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

/** "Ship to Eastfield, GB" or "Collect at Side Hall", for staff. */
const deliveryPhrase = async (
  payload: Payload,
  order: Order,
): Promise<string> => {
  if (order.fulfillmentMethod === 'pickup') {
    const locationId = idOf(order.pickupLocation)
    const location = locationId
      ? await payload
          .findByID({
            collection: LOCATIONS_SLUG,
            depth: 0,
            disableErrors: true,
            id: locationId,
            overrideAccess: true,
          })
          .catch(() => null)
      : null
    return `Collect at ${location?.name ?? 'a location'}`
  }
  const to = order.shippingAddress
  return `Ship to ${[to?.city, to?.country].filter(Boolean).join(', ') || 'the address on the order'}`
}

/**
 * Returns the addresses `notify.orders` names, each once. None is chosen by
 * where the order is collected: the store's staff work every location.
 */
export const staffFor = async (payload: Payload): Promise<string[]> => [
  ...new Set(
    (await storeOptions(payload).notify.orders({ payload })).filter(Boolean),
  ),
]

const totalOf = (order: Order) => order.lines?.total ?? order.amount ?? 0

/**
 * Mails the customer about a turn of their order; a mail failure is
 * logged, never thrown. Given the write the turn was made in, the mail
 * waits for its commit.
 */
export const tellCustomer = async (
  payload: Payload,
  order: Order,
  update: OrderUpdate,
  req?: PayloadRequest,
): Promise<void> => {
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
    payload.logger.error({
      err: error,
      msg: 'store: customer order mail failed',
      orderId: String(order.id),
    })
  }
}

/** Mails staff about an order; a mail failure is logged, never thrown. */
export const tellStaff = async (
  payload: Payload,
  order: Order,
  notice: StaffNotice,
): Promise<void> => {
  try {
    await sendStaffOrderEmail({
      currency: orderCurrencyOf(order, payload),
      delivery: await deliveryPhrase(payload, order),
      notice,
      orderId: order.id,
      orderNumber: orderNumberOf(order.id),
      payload,
      recipients: await staffFor(payload),
      total: totalOf(order),
    })
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'store: staff order mail failed',
      orderId: String(order.id),
    })
  }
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
 * The decline of a hold at capture: the order is unpaid and must not
 * ship; the customer is given a deadline to pay again and staff are
 * told; a job lapses the order at the deadline if nobody has.
 */
const recordDecline = async (
  payload: Payload,
  order: Order,
  transaction: Transaction | undefined,
  error: unknown,
): Promise<Order> => {
  payload.logger.warn({
    err: error,
    msg: 'store: the hold declined at capture',
    orderId: String(order.id),
  })
  const deadline = payAgainBy(new Date())
  const declined = await updateOrder(payload, order.id, {
    payment: {
      ...order.payment,
      payAgainBy: deadline.toISOString(),
      status: 'failed',
    },
  })
  await updateTransaction(payload, transaction?.id, 'failed')
  await payload.jobs.queue({
    input: { orderId: String(order.id) },
    task: LAPSE_ORDER_TASK,
    waitUntil: deadline,
    overrideAccess: true,
  } as never)
  await tellCustomer(payload, declined, {
    kind: 'declined',
    payAgainBy: deadline,
  })
  await tellStaff(payload, declined, { kind: 'declined', payAgainBy: deadline })
  return declined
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
  // Stripe's word on the capture may have been recorded, and the customer
  // told, while it was made.
  const paid = await turnOrder(payload, order.id, req, (current, req) =>
    needsCapture(stateOf(current))
      ? updateOrder(payload, current.id, { payment: result.payment }, req)
      : Promise.resolve(null),
  )
  if (paid) {
    await tellCustomer(payload, paid.order, { kind: 'charged' }, paid.req)
  }
  await tellStaff(payload, paid?.order ?? order, { kind: 'captured' })
  return 'captured'
}

/** The reminder job's work: nudge staff about an order still pending. */
export const remindStaff = async (
  payload: Payload,
  orderId: string,
  day: number,
): Promise<'reminded' | 'skipped'> => {
  const order = await readOrder(payload, orderId)
  if (!needsReminder(stateOf(order))) return 'skipped'
  await tellStaff(payload, order, {
    captureBy: new Date(order.payment?.captureBy ?? captureBy(new Date())),
    day,
    kind: 'reminder',
  })
  return 'reminded'
}

/**
 * The lapse job's work: cancel an order whose declined hold was never paid
 * again. Each payment opened to pay it again is cancelled first, its
 * Checkout session expired, so none can be made after; one already made
 * keeps the order, for its webhook to record. A cancel Stripe refuses is thrown, and the retry reads again.
 */
export const lapseOrder = async (
  payload: Payload,
  orderId: string,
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
  const lapsed = await updateOrder(payload, order.id, { status: 'cancelled' })
  await tellCustomer(payload, lapsed, { kind: 'lapsed' })
  await tellStaff(payload, lapsed, { kind: 'lapsed' })
  return 'lapsed'
}

/**
 * The customer's cancel, while the order is pending: the hold is
 * released, or the money refunded once captured, and both sides are
 * told. Refused once the order has shipped, been collected, or ended.
 * The order's row is held from the decision to the write, Stripe's call
 * included, so a second cancel finds the order cancelled, and Stripe's
 * word on the release or the refund finds it recorded.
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
  const cancelled = await turnOrder(
    payload,
    order.id,
    req,
    async (current, req) => {
      const plan = cancellation(stateOf(current))
      // Money taken toward an order paid at pickup, or reported sent ahead,
      // is a person's to give back: such an order is not cancelled here.
      if (
        plan === 'nothing' ||
        (plan === 'unpaid' &&
          (sumPaymentEntries(current.payment?.entries) > 0 ||
            Boolean(current.payment?.report)))
      ) {
        throw refuse(
          409,
          'store.refusals.cannotCancelHere',
          'This order can no longer be cancelled here.',
        )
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
      money =
        plan === 'unpaid'
          ? 'none'
          : plan === 'release'
            ? 'released'
            : 'refunded'
      const written = await updateOrder(
        payload,
        current.id,
        {
          payment: {
            ...current.payment,
            status: money === 'none' ? 'released' : money,
          },
          status: 'cancelled',
        },
        req,
      )
      await updateTransaction(
        payload,
        transaction?.id,
        plan === 'refund' ? 'refunded' : 'cancelled',
        req,
      )
      return written
    },
  )
  if (cancelled) {
    await tellCustomer(
      payload,
      cancelled.order,
      { kind: 'cancelled', money },
      cancelled.req,
    )
    await tellStaff(payload, cancelled.order, { kind: 'cancelled', money })
  }
  return money
}

/** The order an intent belongs to, through its transaction, or nothing when the intent is not the store's. */
export const orderOfIntent = async (
  payload: Payload,
  paymentIntentId: string,
): Promise<{ order: Order; transaction: Transaction } | undefined> => {
  const transaction = (await payload.findOne({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    where: { 'stripe.paymentIntentID': { equals: paymentIntentId } },
  })) as Transaction | null
  const orderId = idOf(transaction?.order)
  if (!transaction || !orderId) return undefined
  return { order: await readOrder(payload, orderId), transaction }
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
  const paid = await turnOrder(payload, found.order.id, req, async (order) => {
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
  })
  if (!paid) return 'skipped'
  await tellCustomer(payload, paid.order, { kind: 'charged' }, paid.req)
  return 'paid'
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
      return written
    },
  )
  if (!cancelled) return 'skipped'
  const notice = { kind: 'cancelled', money: 'released' } as const
  await tellCustomer(payload, cancelled.order, notice, cancelled.req)
  await tellStaff(payload, cancelled.order, notice)
  return 'released'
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
  const found = await orderOfIntent(payload, paymentIntentId)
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
          payment: { ...order.payment, status: 'refunded' },
          status: order.status === 'cancelled' ? 'cancelled' : 'refunded',
        },
        req,
      )
      await updateTransaction(payload, found.transaction.id, 'refunded', req)
      return written
    },
  )
  if (!refunded) return 'skipped'
  await tellCustomer(
    payload,
    refunded.order,
    { kind: 'refunded' },
    refunded.req,
  )
  return 'refunded'
}
