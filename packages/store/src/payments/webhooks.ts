import type Stripe from 'stripe'

import type { PayloadRequest } from 'payload'

import {
  recordIncomingPayments,
  type RefundRegistration,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import type { StripeWebhookHandlers } from '@pravahaone/payload-payment/stripe'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'

import { getOrderCurrency } from '../options'
import { ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Transaction } from '../types'
import {
  isHeldOrPaid,
  isPaymentMismatch,
  isCouponUsedUpError,
  isSoldOutError,
  getPaymentSummary,
  recordOrder,
  getTransactionForIntent,
} from './confirm'
import {
  getOrderForIntent,
  handleStripeCapture,
  handleStripePartialRefund,
  handleStripeRefund,
  handleStripeRelease,
  sendStaffDisputeNotice,
} from './hold'
import { formatOrderNumber } from './lines'
import { recordPayAgain } from './pay-again'

/**
 * Runs `recordOrder` for a Stripe event. A payment that does not match its
 * transaction is answered as handled: staff have been told and nothing a
 * retry could change will make it match, so Stripe is not asked to send it
 * again. So is one for an order whose item sold out or whose coupon was
 * spent, whose payment was given back.
 */
const recordFromWebhook = async (
  args: Parameters<typeof recordOrder>[0],
): Promise<void> => {
  try {
    await recordOrder(args)
  } catch (error) {
    if (
      !isPaymentMismatch(error) &&
      !isSoldOutError(error) &&
      !isCouponUsedUpError(error)
    ) {
      throw error
    }
  }
}

/**
 * Raises in the payments inbox, for a person to refund or record, a payment
 * the order no longer waits for (it lapsed, or was cancelled); one its
 * transaction already shows as taken changes nothing.
 */
const raiseUnrecorded = async (
  req: PayloadRequest,
  paymentIntent: Stripe.PaymentIntent,
  {
    orderId,
    paidAt,
    transactionId,
  }: {
    orderId: number | string
    paidAt?: null | string
    transactionId: number | string
  },
): Promise<void> => {
  const current = (await req.payload.findByID({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    id: transactionId,
    overrideAccess: true,
    req,
  })) as Transaction
  if (current.status === 'succeeded' || current.status === 'refunded') return
  await recordIncomingPayments({
    payload: req.payload,
    req,
    rows: [
      {
        amount: paymentIntent.amount_received || paymentIntent.amount,
        currency: paymentIntent.currency,
        key: `${paymentIntent.id}:unrecorded`,
        memo: `Paid through Stripe for order ${formatOrderNumber(orderId)}, which was no longer waiting for it: nothing was recorded on it. Refund it in Stripe, or record it by hand, and set this aside saying which.`,
        method: 'other',
        raw: { orderId: String(orderId) },
        receivedAt: paidAt ?? new Date().toISOString(),
        reference: paymentIntent.id,
      },
    ],
    source: 'stripe',
  })
}

/**
 * The Stripe event handlers of the store, registered on the payment plugin's
 * webhook route. `payment_intent.amount_capturable_updated` is a hold
 * placed, and records the order for a browser that closed before
 * `confirmOrder` ran. `payment_intent.succeeded` is a capture: it records
 * the order the same way if it is not yet recorded, else marks it paid when
 * the capture was made from the Stripe dashboard, or paid again when the
 * customer paid after a decline, or else raises it in the payments inbox.
 * `payment_intent.canceled` is a hold released, from the dashboard or by
 * Stripe when its seven days ran out, and cancels the order.
 *
 * Refunds are read by the payment plugin (`storeRefunds`). A PaymentIntent
 * no store transaction opened (a donation's, a booking's, another app's on a
 * shared Stripe account) is left alone, and no handler changes what the
 * order already knows.
 */
export const STORE_STRIPE_WEBHOOKS: StripeWebhookHandlers = {
  'payment_intent.amount_capturable_updated': async ({
    event,
    req,
    stripe,
  }) => {
    const paymentIntent = event.data.object as Stripe.PaymentIntent
    if (!isHeldOrPaid(paymentIntent.status)) return
    const transaction = await getTransactionForIntent(req, paymentIntent)
    if (!transaction) return
    await recordFromWebhook({
      payment: await getPaymentSummary(stripe, paymentIntent),
      paymentIntent,
      req,
      transaction,
    })
  },

  'payment_intent.succeeded': async ({ event, req, stripe }) => {
    const paymentIntent = event.data.object as Stripe.PaymentIntent
    const transaction = await getTransactionForIntent(req, paymentIntent)
    if (!transaction) return
    const orderId = getId(transaction.order)
    if (orderId) {
      // A payment made again after a decline, or a capture of the hold:
      // the order's state tells which, and each is recorded once.
      const payment = await getPaymentSummary(stripe, paymentIntent)
      if (
        (await recordPayAgain({
          payment,
          paymentIntentId: paymentIntent.id,
          req,
          transaction,
        })) === 'skipped' &&
        (await handleStripeCapture(req, paymentIntent.id)) === 'skipped'
      ) {
        await raiseUnrecorded(req, paymentIntent, {
          orderId,
          paidAt: payment.paidAt,
          transactionId: transaction.id,
        })
      }
      return
    }
    await recordFromWebhook({
      payment: await getPaymentSummary(stripe, paymentIntent),
      paymentIntent,
      req,
      transaction,
    })
  },

  'payment_intent.canceled': async ({ event, req }) => {
    const paymentIntent = event.data.object as Stripe.PaymentIntent
    await handleStripeRelease(req, paymentIntent.id)
  },
}

/**
 * The store's refund and dispute handlers for the payment plugin. An order
 * is found by the PaymentIntent its transaction opened. A whole refund marks
 * the order and its transaction refunded and tells the customer; a partial
 * one, from the admin panel or Stripe's dashboard, is recorded as the
 * order's `refundedAmount`, partially refunded, and the customer told, and
 * the payments inbox raises it too.
 *
 * Once marked, the order stays refunded, even when the refund later fails
 * at Stripe: what it was before (paid, shipped, collected) is not kept, and
 * staff cannot set a refunded order going again. Such a failure is for a
 * person to settle with the customer.
 *
 * A dispute, opened or settled, is told to the addresses `notify.orders`
 * names and marks nothing on the order: it can still be shipped or
 * collected, and the customer is not written to.
 */
export const storeRefunds: RefundRegistration = {
  find: async ({ paymentId, req }) => {
    // Read in the request's transaction: a payment recorded in it is found.
    const found = await getOrderForIntent(req.payload, paymentId, req)
    if (!found) return []
    const { order, transaction } = found
    const amount = transaction.amount ?? order.amount ?? 0
    const currency =
      transaction.currency ?? getOrderCurrency(order, req.payload)
    return [
      {
        amount,
        collection: ORDERS_SLUG,
        doc: String(order.id),
        label: `Order ${formatOrderNumber(order.id)} (${formatAmount(amount, currency, getFormattingLocale('en', getSiteCountry(req.payload)))})`,
      },
    ]
  },
  markPartRefunded: async ({ paymentId, refunded, req }) => {
    await handleStripePartialRefund(req, paymentId, refunded)
  },
  markRefunded: async ({ paymentId, req }) => {
    await handleStripeRefund(req, paymentId)
  },
  owner: 'store',
  tellOfDispute: async ({ dispute, inbox, paymentId, req, step }) => {
    await sendStaffDisputeNotice({ dispute, inbox, paymentId, req, step })
  },
}
