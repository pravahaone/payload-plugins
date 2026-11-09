import type Stripe from 'stripe'

import type { PayloadRequest } from 'payload'

import { ensureStripeCustomer } from '@pravahaone/payload-payment'
import { idOf } from '@pravahaone/shared'
import { refuse, withTransaction } from '@pravahaone/shared/payload'

import { canPayAgain } from '../lib/hold'
import { orderCurrencyOf } from '../options'
import { ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Order, Transaction, User } from '../types'
import {
  isHeldOrPaid,
  lockTransaction,
  paymentSummaryOf,
  type PaymentSummary,
} from './confirm'
import {
  stateOf,
  storeStripe,
  tellCustomer,
  tellStaff,
  transactionOf,
} from './hold'
import { resolveRevenueLocation } from './revenue-location'

/** A PaymentIntent the customer has not paid yet can be shown again. */
const REOPENABLE: ReadonlySet<Stripe.PaymentIntent.Status> = new Set([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
])

const totalOf = (order: Order) => order.lines?.total ?? order.amount ?? 0

/**
 * Opens the payment a customer makes again after their hold declined: a new PaymentIntent for the order's total,
 * charged at once rather than held, on the account's Stripe customer,
 * recorded as another transaction on the same order. A payment opened
 * and not yet made is shown again rather than doubled. Refused unless
 * the order is waiting to be paid again.
 */
export const openPayAgain = async ({
  order,
  req,
}: {
  order: Order
  req: PayloadRequest
}): Promise<{ clientSecret: string; paymentIntentID: string }> => {
  if (!canPayAgain(stateOf(order))) {
    throw refuse(
      409,
      'store.refusals.notAwaitingPayment',
      'This order is not waiting to be paid again.',
    )
  }
  // The customer as the plugin reads them: an app with no generated types
  // gets the fallback rather than Payload's untyped user. None for a
  // guest's order, which its link opened.
  const user = req.user as null | User
  const total = totalOf(order)
  if (total <= 0) {
    throw refuse(
      400,
      'store.refusals.nothingToCharge',
      'There is nothing to charge for this order.',
    )
  }
  const stripe = storeStripe.client(req.payload)

  const last = await transactionOf(req.payload, order)
  if (last?.status === 'pending' && last.stripe?.paymentIntentID) {
    const current = await stripe.paymentIntents
      .retrieve(last.stripe.paymentIntentID)
      .catch(() => null)
    if (current && REOPENABLE.has(current.status) && current.client_secret) {
      return {
        clientSecret: current.client_secret,
        paymentIntentID: current.id,
      }
    }
  }

  // The same Stripe customer the hold was on; made for an account if
  // somehow none was. A guest pays as nobody's.
  const stripeCustomerId =
    last?.stripe?.customerID ||
    (user
      ? await ensureStripeCustomer({ payload: req.payload, req, user })
      : undefined)
  // Whose revenue the order is: the location that hands it over, or the
  // main location, which ships.
  const revenueLocation = await resolveRevenueLocation(
    req.payload,
    order.fulfillmentMethod === 'pickup' ? order.pickupLocation : null,
    req,
  )
  const intent = await stripe.paymentIntents.create({
    amount: total,
    currency: orderCurrencyOf(order, req.payload).toLowerCase(),
    ...(stripeCustomerId ? { customer: stripeCustomerId } : {}),
    metadata: {
      orderID: String(order.id),
      customer: user?.publicId ?? '',
      ...(order.fulfillmentMethod
        ? { fulfillment: order.fulfillmentMethod }
        : {}),
      paymentType: 'store',
      ...(revenueLocation ? { location: revenueLocation } : {}),
    },
    // A card, whatever the shared Dashboard enables: the store has no
    // state for a payment that settles days later, and a bank debit left
    // `processing` would lapse the order while the money is still coming.
    allowed_payment_method_types: ['card'],
  })
  const transaction = (await req.payload.create({
    collection: TRANSACTIONS_SLUG,
    data: {
      amount: intent.amount,
      contactPhone: order.contactPhone ?? undefined,
      currency: orderCurrencyOf(order, req.payload) as Transaction['currency'],
      customer: idOf(order.customer),
      customerEmail: order.customerEmail,
      customerName: order.customerName,
      deviceTimezone: order.deviceTimezone,
      preferredLocale: order.preferredLocale,
      fulfillmentMethod: order.fulfillmentMethod ?? undefined,
      items: (order.items ?? []).map((item) => ({
        product: idOf(item.product),
        quantity: item.quantity,
        variant: idOf(item.variant),
      })),
      lines: order.lines ?? undefined,
      order: order.id,
      paymentMethod: 'stripe',
      pickupLocation: idOf(order.pickupLocation),
      shippingAddress: order.shippingAddress ?? undefined,
      status: 'pending',
      stripe: { customerID: stripeCustomerId, paymentIntentID: intent.id },
    } as never,
    overrideAccess: true,
    req,
  })) as Transaction
  await req.payload.update({
    collection: ORDERS_SLUG,
    data: {
      transactions: [
        ...(order.transactions ?? []).map((entry) => idOf(entry)),
        transaction.id,
      ].filter(Boolean),
    },
    depth: 0,
    id: order.id,
    overrideAccess: true,
    req,
  })
  return {
    clientSecret: intent.client_secret ?? '',
    paymentIntentID: intent.id,
  }
}

/**
 * Marks an order paid again, once: the transaction is locked so the
 * browser's report and Stripe's webhook, arriving together, record one
 * payment and send one set of mails. An order no longer waiting to be
 * paid again (already paid, cancelled, or lapsed) is left as it is.
 */
export const recordPayAgain = async ({
  payment,
  req,
  transaction,
}: {
  payment: PaymentSummary
  req: PayloadRequest
  transaction: Transaction
}): Promise<'paid' | 'skipped'> => {
  const orderId = idOf(transaction.order)
  if (!orderId) return 'skipped'
  let paid: Order | undefined
  await withTransaction(req, async () => {
    await lockTransaction(req, transaction.id)
    const order = (await req.payload.findByID({
      collection: ORDERS_SLUG,
      depth: 0,
      id: orderId,
      overrideAccess: true,
      req,
    })) as Order
    if (canPayAgain(stateOf(order))) {
      paid = (await req.payload.update({
        collection: ORDERS_SLUG,
        data: {
          payment: {
            ...order.payment,
            ...payment,
            captureBy: null,
            payAgainBy: null,
            status: 'paid',
          },
        } as never,
        id: order.id,
        overrideAccess: true,
        req,
      })) as Order
      await req.payload.update({
        collection: TRANSACTIONS_SLUG,
        data: { status: 'succeeded' },
        depth: 0,
        id: transaction.id,
        overrideAccess: true,
        req,
      })
    }
  })
  if (!paid) return 'skipped'
  await tellCustomer(req.payload, paid, { kind: 'paid' })
  await tellStaff(req.payload, paid, { kind: 'paid' })
  return 'paid'
}

/**
 * The browser reports the payment it made again; the server asks Stripe,
 * never the browser, whether it went through, and records it. The
 * intent must be one opened for this order.
 */
export const confirmPayAgain = async ({
  order,
  paymentIntentId,
  req,
}: {
  order: Order
  paymentIntentId: string
  req: PayloadRequest
}): Promise<'paid' | 'skipped'> => {
  const found = await req.payload.find({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { order: { equals: order.id } },
        { 'stripe.paymentIntentID': { equals: paymentIntentId } },
      ],
    },
  })
  const transaction = found.docs[0] as Transaction | undefined
  if (!transaction) {
    throw refuse(
      404,
      'store.refusals.noPaymentStarted',
      'No payment was started for this order.',
    )
  }
  const stripe = storeStripe.client(req.payload)
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
    expand: ['latest_charge'],
  })
  if (!isHeldOrPaid(paymentIntent.status)) {
    throw refuse(
      402,
      'store.refusals.paymentIncomplete',
      'The payment has not completed.',
    )
  }
  return recordPayAgain({
    payment: await paymentSummaryOf(stripe, paymentIntent),
    req,
    transaction,
  })
}
