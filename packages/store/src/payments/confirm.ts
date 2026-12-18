import type Stripe from 'stripe'

import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import { APIError } from 'payload'
import type { PayloadRequest } from 'payload'

import { applyRefundsAndDisputes } from '@pravahaone/payload-payment'
import {
  sanitizeError,
  getStripePaidWith,
  getStripeSiteMark,
  type StripePaidWith,
} from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'
import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import { sendOrderConfirmationEmail } from '../email/order-confirmation'
import { sendStaffPaymentMismatchEmail } from '../email/staff-order'
import { getPickupLocationName } from '../lib/delivery'
import { getCaptureDate } from '../lib/hold'
import { getTotal } from '../lib/orders'
import { getOrderCurrency } from '../options'
import { resolveBuyer } from '../server/buyer'
import { isGuestCartSecret } from '../server/cart'
import { computeOrderLinkKey } from '../server/order-link'
import { takeStock } from '../server/stock'
import { CARTS_SLUG, ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Order, Transaction } from '../types'
import { hasCouponUsesLeft, recordCouponRedemptions } from './coupon-hold'
import {
  queueHoldJobs,
  getStaffRecipients,
  storeStripe,
  sendStaffUpdate,
} from './hold'
import { buildMailItems, formatOrderNumber } from './lines'

/**
 * Serializes the confirmation of one payment: the transaction is locked for
 * the request's database transaction (`lockRow`), so the browser's
 * `confirmOrder` and Stripe's webhook for the hold, arriving together, write
 * one order between them.
 */
export const lockTransaction = (
  req: PayloadRequest,
  transactionId: number | string,
): Promise<void> =>
  lockRow(req, { collection: TRANSACTIONS_SLUG, id: transactionId })

/** How an order is paid, as the order records it for the customer. */
export type PaymentSummary = NonNullable<Order['payment']>

/** Returns whether a PaymentIntent is a hold the order can record, or paid. */
export const isHeldOrPaid = (
  status: Stripe.PaymentIntent.Status,
): status is 'requires_capture' | 'succeeded' =>
  status === 'requires_capture' || status === 'succeeded'

/**
 * Returns the payment as a statement shows it, from the charge behind a
 * PaymentIntent: held or paid, the method's name, and for a card its brand
 * and last four. Nothing Stripe holds beyond that leaves it. A hold carries the
 * day the job charges it. A charge that cannot be read gives the times
 * alone; the order is still recorded.
 */
export const getPaymentSummary = async (
  stripe: Stripe,
  paymentIntent: Pick<Stripe.PaymentIntent, 'latest_charge' | 'status'>,
): Promise<PaymentSummary> => {
  // The guest is waiting on this answer, so a charge Stripe cannot show
  // right now is not a reason to refuse the order.
  const paid = await getStripePaidWith(stripe, paymentIntent).catch(
    (): StripePaidWith => ({
      method: 'other',
      paidAt: new Date().toISOString(),
    }),
  )
  const held = paymentIntent.status === 'requires_capture'
  return {
    authorizedAt: paid.paidAt,
    captureBy: held
      ? getCaptureDate(new Date(paid.paidAt)).toISOString()
      : undefined,
    cardBrand: paid.cardBrand,
    cardLast4: paid.cardLast4,
    // The payment plugin's method name, as every plugin records it; Stripe's
    // own name for the instrument sits beside it.
    method: paid.method,
    paidAt: held ? undefined : paid.paidAt,
    processorMethod: paid.processorMethod,
    status: held ? 'authorized' : 'paid',
  }
}

/** The refusal key for a payment that does not match its transaction. */
const PAYMENT_MISMATCH = 'store.refusals.paymentMismatch'

/**
 * Returns why a Stripe payment cannot settle the transaction that opened it,
 * or `null` when it can: its amount or its currency differs from what the
 * store opened it for. The store makes the PaymentIntent from the
 * transaction, so a difference means it was changed at Stripe after
 * checkout; the order is not recorded from it.
 */
export const getSettlementMismatch = (
  paymentIntent: Pick<Stripe.PaymentIntent, 'amount' | 'currency'>,
  transaction: Pick<Transaction, 'amount' | 'currency'>,
): 'amount' | 'currency' | null => {
  if (paymentIntent.amount !== transaction.amount) return 'amount'
  if (
    paymentIntent.currency.toUpperCase() !==
    String(transaction.currency ?? '').toUpperCase()
  ) {
    return 'currency'
  }
  return null
}

const getRefusalKey = (error: unknown): string | undefined =>
  error instanceof APIError
    ? (error.data as null | { refusal?: { key?: string } })?.refusal?.key
    : undefined

/**
 * Returns whether an error is the refusal of a payment that does not match
 * its transaction.
 */
export const isPaymentMismatch = (error: unknown): boolean =>
  getRefusalKey(error) === PAYMENT_MISMATCH

/** Returns whether an error refuses an order because an item sold out. */
export const isSoldOutError = (error: unknown): boolean => {
  const key = getRefusalKey(error)
  return (
    key === 'store.refusals.soldOut' ||
    key === 'store.refusals.soldOutWhilePaying'
  )
}

/**
 * Returns whether an error refuses an order because its coupon was used as
 * many times as it can be.
 */
export const isCouponUsedUpError = (error: unknown): boolean => {
  const key = getRefusalKey(error)
  return (
    key === 'store.refusals.couponUsedUp' ||
    key === 'store.refusals.couponUsedUpWhilePaying'
  )
}

/** Returns the refusal of a checkout for more than stock holds. */
export const createSoldOutError = () =>
  createRefusalError(
    409,
    'store.refusals.soldOut',
    'An item in the cart is sold out.',
  )

/**
 * Gives back a payment made for an order that was not placed: a hold is
 * released, a payment already taken is refunded. One Stripe cannot act on
 * now is logged; a hold nobody captures ends by itself within seven days.
 */
const giveBackUnplaced = async (
  req: PayloadRequest,
  paymentIntentId: string,
): Promise<void> => {
  const stripe = storeStripe.client(req.payload)
  try {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId)
    if (intent.status === 'succeeded') {
      await stripe.refunds.create(
        { payment_intent: paymentIntentId },
        { idempotencyKey: `unplaced-${paymentIntentId}` },
      )
    } else if (intent.status !== 'canceled') {
      await stripe.paymentIntents.cancel(paymentIntentId)
    }
  } catch (error) {
    req.payload.logger.error({
      ...sanitizeError(error),
      msg: 'store: the payment for an order that sold out was not given back',
      paymentIntentId,
    })
  }
}

/**
 * Returns the transaction a PaymentIntent pays, or undefined when the
 * PaymentIntent is not the store's: the one it is recorded on, else the one
 * its metadata names (`transactionID`), which a Checkout session's
 * PaymentIntent carries before the order records it. A PaymentIntent made by
 * another app sharing the Stripe account names that app's transaction,
 * never this one's.
 */
export const getTransactionForIntent = async (
  req: PayloadRequest,
  paymentIntent: Pick<Stripe.PaymentIntent, 'id' | 'metadata'>,
): Promise<Transaction | undefined> => {
  const found = await req.payload.findOne({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    req,
    where: { 'stripe.paymentIntentID': { equals: paymentIntent.id } },
    overrideAccess: true,
  })
  if (found) return found as Transaction
  const named = paymentIntent.metadata?.transactionID
  if (
    paymentIntent.metadata?.paymentType !== 'store' ||
    !named ||
    getStripeSiteMark(req.payload).madeElsewhere(paymentIntent.metadata)
  ) {
    return undefined
  }
  const transaction = (await req.payload.findByID({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    disableErrors: true,
    id: named,
    req,
    overrideAccess: true,
  })) as null | Transaction
  // A PaymentIntent another payment already took is not this one's.
  return transaction && !transaction.stripe?.paymentIntentID
    ? transaction
    : undefined
}

/**
 * Returns whether the transaction's cart became an order through another
 * transaction. The cart is locked for the request's database transaction,
 * so two payments of one cart record one order between them.
 */
const cartOrdered = async (
  req: PayloadRequest,
  transaction: Transaction,
): Promise<boolean> => {
  const cartId = getId(transaction.cart)
  if (!cartId) return false
  await lockRow(req, { collection: CARTS_SLUG, id: cartId })
  const cart = (await req.payload.findByID({
    collection: CARTS_SLUG,
    depth: 0,
    disableErrors: true,
    id: cartId,
    req,
    overrideAccess: true,
    select: { purchasedAt: true },
  })) as null | { purchasedAt?: null | string }
  return Boolean(cart?.purchasedAt)
}

/**
 * Turns a held or paid transaction into the order it was opened for, once:
 * the items, lines, delivery and contact it recorded become the order; the
 * cart is marked purchased; the transaction is linked and marked (pending
 * while the hold stands or the order is to be paid at pickup, succeeded once
 * paid); each coupon redeemed is counted; the hold's capture and reminders
 * are queued; the customer and staff are emailed. Called from the browser's
 * `confirmOrder` and from Stripe's webhook alike, and idempotent, so
 * whichever comes second finds the order and returns it.
 *
 * A Stripe payment that does not match the transaction
 * (`getSettlementMismatch`), or a cart another transaction already made an
 * order of, records no order: the transaction is marked failed, staff are
 * told once of a Stripe payment, by whichever caller found it first, and
 * every caller is refused (`isPaymentMismatch` tells the refusal apart).
 * An item that tracks stock and has too few left records no order either:
 * the transaction is marked failed, the payment given back, and every
 * caller refused (`isSoldOutError`). The order keeps what it took from stock.
 * So does a coupon with a limit whose uses are all spent or held by other
 * checkouts, since a checkout's hold on it lapses (`isCouponUsedUpError`).
 */
export const recordOrder = async ({
  payment,
  paymentIntent,
  req,
  transaction,
}: {
  /** How it is paid, for the order's record; a hold from now when unknown. */
  payment?: PaymentSummary
  /**
   * What is charged, or owed: the PaymentIntent's amount, or the
   * transaction's for an order paid at pickup.
   */
  paymentIntent: Pick<Stripe.PaymentIntent, 'amount' | 'currency'> & {
    id?: string
  }
  req: PayloadRequest
  transaction: Transaction
}): Promise<Order> => {
  let order: Order | undefined
  let mismatched = false
  let alreadyOrdered = false
  let unplaced: 'couponUsedUp' | 'soldOut' | undefined
  await withTransaction(req, async () => {
    await lockTransaction(req, transaction.id)
    const current = (await req.payload.findByID({
      collection: TRANSACTIONS_SLUG,
      depth: 0,
      id: transaction.id,
      req,
      overrideAccess: true,
    })) as Transaction
    const existing = getId(current.order)
    const differs = Boolean(
      paymentIntent.id && getSettlementMismatch(paymentIntent, current),
    )
    alreadyOrdered = !existing && !differs && (await cartOrdered(req, current))
    if (!existing && (differs || alreadyOrdered)) {
      mismatched = true
      if (current.status !== 'failed') {
        await req.payload.update({
          collection: TRANSACTIONS_SLUG,
          data: {
            status: 'failed',
            stripe: { ...current.stripe, paymentIntentID: paymentIntent.id },
          },
          depth: 0,
          id: current.id,
          req,
          overrideAccess: true,
        })
        // Staff are told once, in the transaction that marks it failed.
        if (paymentIntent.id) {
          await sendPaymentMismatchNotice(req, {
            alreadyOrdered,
            paymentIntent: { ...paymentIntent, id: paymentIntent.id },
            transaction: current,
          })
        }
      }
    } else if (existing) {
      order = (await req.payload.findByID({
        collection: ORDERS_SLUG,
        depth: 0,
        id: existing,
        req,
        overrideAccess: true,
      })) as Order
    } else if (current.status === 'failed') {
      // Refused once, for a sold-out item or a spent coupon: it stays refused.
      unplaced = (await hasCouponUsesLeft(req, current))
        ? 'soldOut'
        : 'couponUsedUp'
    } else {
      // A limited coupon is counted again first, and each item that tracks
      // stock is taken, each under its document's lock: of two orders for
      // the last use or the last item, the second finds none.
      const couponUsable = await hasCouponUsesLeft(req, current)
      const taken = couponUsable
        ? await takeStock(
            req,
            current.items ?? [],
            current.fulfillmentMethod === 'pickup'
              ? (getId(current.pickupLocation) ?? null)
              : null,
          )
        : undefined
      if (!taken) {
        unplaced = couponUsable ? 'soldOut' : 'couponUsedUp'
        await req.payload.update({
          collection: TRANSACTIONS_SLUG,
          data: {
            status: 'failed',
            ...(paymentIntent.id
              ? {
                  stripe: {
                    ...current.stripe,
                    paymentIntentID: paymentIntent.id,
                  },
                }
              : {}),
          },
          depth: 0,
          id: current.id,
          req,
          overrideAccess: true,
        })
        return
      }
      order = (await req.payload.create({
        collection: ORDERS_SLUG,
        data: {
          amount: paymentIntent.amount,
          contactPhone: current.contactPhone,
          currency: paymentIntent.currency.toUpperCase(),
          customer: getId(current.customer),
          customerEmail: current.customerEmail,
          customerName: current.customerName,
          deviceTimezone: current.deviceTimezone,
          preferredLocale: current.preferredLocale,
          fulfillment: { status: 'pending' },
          fulfillmentMethod: current.fulfillmentMethod ?? 'ship',
          items: (current.items ?? []).map((item) => ({
            product: getId(item.product),
            quantity: item.quantity,
            variant: getId(item.variant),
          })),
          lines: current.lines,
          note: current.note,
          payment: payment ?? {
            authorizedAt: new Date().toISOString(),
            captureBy: getCaptureDate(new Date()).toISOString(),
            status: 'authorized',
          },
          pickupLocation: getId(current.pickupLocation),
          shippingAddress: current.billingAddress,
          status: 'processing',
          ...(taken.length > 0 ? { stock: { taken } } : {}),
          termsAcceptedAt: current.termsAcceptedAt,
          termsAcceptedVersion: current.termsAcceptedVersion,
          termsAcceptedVersionId: current.termsAcceptedVersionId,
          transactions: [current.id],
        } as never,
        req,
        overrideAccess: true,
      })) as Order
      // Queued with the order, so a hold is never left without its capture.
      if (order.payment?.status === 'authorized') {
        await queueHoldJobs(req.payload, order, req)
      }
      const cartId = getId(current.cart)
      if (cartId) {
        // Through the adapter: the ecommerce plugin's cart hook would price
        // the bought cart again, reading each product outside this
        // transaction, on a second connection while this one holds a row.
        await req.payload.db.updateOne({
          collection: CARTS_SLUG,
          data: { purchasedAt: new Date().toISOString() },
          id: cartId,
          req,
          returning: false,
        })
      }
      await req.payload.update({
        collection: TRANSACTIONS_SLUG,
        data: {
          order: order.id,
          status: order.payment?.status === 'paid' ? 'succeeded' : 'pending',
          ...(paymentIntent.id
            ? {
                stripe: {
                  ...current.stripe,
                  paymentIntentID: paymentIntent.id,
                },
              }
            : {}),
        },
        depth: 0,
        id: current.id,
        req,
        overrideAccess: true,
      })
      await recordCouponRedemptions(req, current.lines, 1)
      // The customer and staff are told in the transaction that records the
      // order: the emails wait on the mail queue for its commit.
      await mailConfirmation(req, order)
      await sendStaffUpdate(
        req.payload,
        order,
        order.payment?.status === 'due'
          ? { kind: 'placedUnpaid' }
          : {
              captureBy: new Date(
                order.payment?.captureBy ?? getCaptureDate(new Date()),
              ),
              kind: 'placed',
            },
        req,
      )
    }
  })

  if (unplaced) {
    if (paymentIntent.id) await giveBackUnplaced(req, paymentIntent.id)
    if (unplaced === 'couponUsedUp') {
      throw paymentIntent.id
        ? createRefusalError(
            409,
            'store.refusals.couponUsedUpWhilePaying',
            'That code has been used as many times as it can be, so the order was not placed. The hold on your card is released.',
          )
        : createRefusalError(
            409,
            'store.refusals.couponUsedUp',
            'That code has been used as many times as it can be, so the order was not placed.',
          )
    }
    throw paymentIntent.id
      ? createRefusalError(
          409,
          'store.refusals.soldOutWhilePaying',
          'An item sold out while you were paying, so the order was not placed. The hold on your card is released.',
        )
      : createSoldOutError()
  }

  // A payment of a cart that is already an order goes back, as a sold-out
  // item's does.
  if (alreadyOrdered && paymentIntent.id) {
    await giveBackUnplaced(req, paymentIntent.id)
  }
  if (mismatched || !order) {
    req.payload.logger.error({
      intentAmount: paymentIntent.amount,
      intentCurrency: paymentIntent.currency,
      msg: 'store: a card payment does not match its transaction; no order recorded',
      paymentIntentId: paymentIntent.id,
      transactionAmount: transaction.amount,
      transactionId: String(transaction.id),
    })
    throw createRefusalError(
      409,
      'store.refusals.paymentMismatch',
      'This payment does not match the order, so the order was not placed.',
    )
  }

  // A charge refunded or disputed before its order was recorded found
  // nothing to mark then; it is marked now. Stripe is asked after the
  // commit, so a slow answer holds no row of the order.
  if (paymentIntent.id && order.payment?.status === 'paid') {
    await applyRefundsAndDisputes({
      paymentId: paymentIntent.id,
      processor: 'stripe',
      req,
    })
  }

  return order
}

/**
 * Tells the customer their order is recorded, in the database transaction
 * that records it. An email that cannot be sent is retried by the mail queue
 * and never undoes the order; one that cannot be queued fails the
 * transaction, as any other part of it would, for the caller to try again.
 */
const mailConfirmation = async (req: PayloadRequest, order: Order) => {
  const buyer = await resolveBuyer(req.payload, order, req)
  if (!buyer) return

  await sendOrderConfirmationEmail({
    currency: getOrderCurrency(order, req.payload),
    customerEmail: buyer.email,
    customerLocale: buyer.locale,
    customerName: buyer.name,
    fulfillment: order,
    items: await buildMailItems(req.payload, order.items, req),
    lines: order.lines ?? {},
    locationName: await getPickupLocationName(req.payload, order, req),
    orderNumber: formatOrderNumber(order.id),
    orderUrl: buyer.orderUrl,
    payAtPickup: order.payment?.status === 'due',
    payload: req.payload,
    req,
    total: getTotal(order),
  })
}

/**
 * Tells staff of a Stripe payment that does not match its order, in the
 * database transaction that marks it failed.
 */
const sendPaymentMismatchNotice = async (
  req: PayloadRequest,
  {
    alreadyOrdered,
    paymentIntent,
    transaction,
  }: {
    alreadyOrdered: boolean
    paymentIntent: Pick<Stripe.PaymentIntent, 'amount' | 'currency' | 'id'>
    transaction: Transaction
  },
): Promise<void> =>
  sendStaffPaymentMismatchEmail({
    alreadyOrdered,
    expected: {
      amount: transaction.amount ?? 0,
      currency: String(transaction.currency ?? ''),
    },
    payload: req.payload,
    paymentIntentId: paymentIntent.id,
    received: {
      amount: paymentIntent.amount,
      currency: paymentIntent.currency.toUpperCase(),
    },
    recipients: await getStaffRecipients(req.payload, req),
    req,
    transactionId: transaction.id,
  })

/**
 * Returns whether the request may place the order its transaction opened:
 * the signed-in customer whose transaction it is, or a guest holding the
 * secret of the cart it was opened for (`data.secret`, as the ecommerce
 * plugin's client sends it).
 */
export const canPlaceOrder = async (
  req: PayloadRequest,
  transaction: Transaction,
  data: unknown,
): Promise<boolean> =>
  req.user
    ? String(getId(transaction.customer)) === String(req.user.id)
    : !transaction.customer &&
      (await isGuestCartSecret(
        req,
        getId(transaction.cart),
        (data as null | { secret?: unknown })?.secret,
      ))

/**
 * Returns the key a guest's order page opens by; an account's order needs
 * none, being on the account.
 */
export const getOrderKey = (
  req: PayloadRequest,
  order: Order,
): { orderKey?: string } =>
  order.customer
    ? {}
    : { orderKey: computeOrderLinkKey(req.payload.secret, order.id) }

/** Returns the PaymentIntent a Checkout session opened, with its charge. */
export const getSessionPaymentIntent = (
  session: Pick<Stripe.Checkout.Session, 'payment_intent'>,
): null | Stripe.PaymentIntent =>
  typeof session.payment_intent === 'object' ? session.payment_intent : null

/**
 * Confirms an order as the plugin's `confirmOrder`: the browser comes back
 * from Stripe's page with the Checkout session's id; the server asks Stripe,
 * never the browser, whether the hold stands, and records the order from the
 * transaction that opened the session, or returns the order Stripe's webhook
 * recorded first. The transaction must be the signed-in customer's own, or a
 * guest's whose cart's secret the request holds.
 */
export const confirmStoreOrder: PaymentAdapter['confirmOrder'] = async ({
  data,
  req,
}) => {
  const sessionId = data.sessionID
  if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
    // server-string: a request no page sends
    throw new APIError('A Checkout session is required.', 400)
  }
  const transaction = (await req.payload.findOne({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    req,
    where: { 'stripe.checkoutSessionID': { equals: sessionId } },
    overrideAccess: true,
  })) as null | Transaction
  if (!transaction || !(await canPlaceOrder(req, transaction, data))) {
    throw createRefusalError(
      404,
      'store.refusals.noPaymentStarted',
      'No payment was started for this cart.',
    )
  }
  const answer = (order: Order) => ({
    message: 'Order confirmed',
    orderID: order.id,
    ...getOrderKey(req, order),
    transactionID: transaction.id,
  })
  // Stripe's webhook for the hold may have recorded the order already.
  const recorded = getId(transaction.order)
  if (recorded) {
    return answer(
      (await req.payload.findByID({
        collection: ORDERS_SLUG,
        depth: 0,
        id: recorded,
        req,
        overrideAccess: true,
      })) as Order,
    )
  }
  const stripe = storeStripe.client(req.payload)
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['payment_intent.latest_charge'],
  })
  const paymentIntent = getSessionPaymentIntent(session)
  if (!paymentIntent || !isHeldOrPaid(paymentIntent.status)) {
    throw createRefusalError(
      402,
      'store.refusals.paymentIncomplete',
      'The payment has not completed.',
    )
  }
  return answer(
    await recordOrder({
      payment: await getPaymentSummary(stripe, paymentIntent),
      paymentIntent,
      req,
      transaction,
    }),
  )
}
