import type { PayloadRequest } from 'payload'

import { applyRefundsAndDisputes } from '@pravahaone/payload-payment'
import {
  ensureStripeCustomer,
  stripeSiteMark,
} from '@pravahaone/payload-payment/stripe'
import { idOf } from '@pravahaone/shared'
import {
  defaultLocaleOf,
  isSiteLocale,
  lockRow,
  refuse,
  withTransaction,
} from '@pravahaone/shared/payload'

import { canPayAgain, payAgainOver } from '../lib/hold'
import { totalOf } from '../lib/orders'
import { guestOrderPath, ORDERS_PATH } from '../lib/routes'
import { orderCurrencyOf } from '../options'
import { ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import type { Order, Transaction, User } from '../types'
import {
  intentOfSession,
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
import { orderNumberOf, stripeLineOf } from './lines'
import { resolveRevenueLocation } from './revenue-location'

/**
 * Returns where Stripe's page sends a payment made again: the order's own
 * page, with the session's id.
 */
const payAgainReturn = (
  payload: PayloadRequest['payload'],
  order: Order,
  locale: string,
  key: null | string,
) => {
  const id = String(order.id)
  const page = key
    ? `${guestOrderPath(locale, id, key)}&`
    : `/${locale}${ORDERS_PATH}?`
  return `${payload.config.serverURL}${page}pay-again=${encodeURIComponent(id)}`
}

/**
 * Opens the payment a customer makes again after their hold declined: a
 * Stripe Checkout session for the order's total, charged at once rather
 * than held, on the account's Stripe customer, recorded as another
 * transaction on the same order. A session opened and still open is
 * returned to rather than doubled. Refused unless the order is waiting to
 * be paid again, and once its time to pay again is over. A guest's order
 * comes back to the page its link opens (`key`); a member's to their
 * orders.
 */
export const openPayAgain = ({
  key = null,
  locale,
  order: given,
  req,
}: {
  key?: null | string
  locale?: unknown
  order: Order
  req: PayloadRequest
}): Promise<{ url: string }> =>
  // The order stays locked from the search for an open page to the write of
  // a new one, so two clicks open one payment between them.
  withTransaction(req, async () => {
    await lockRow(req, { collection: ORDERS_SLUG, id: given.id })
    const order = (await req.payload.findByID({
      collection: ORDERS_SLUG,
      depth: 0,
      id: given.id,
      overrideAccess: true,
      req,
    })) as Order
    return openOn(order, { key, locale, req })
  })

const openOn = async (
  order: Order,
  {
    key,
    locale,
    req,
  }: { key: null | string; locale?: unknown; req: PayloadRequest },
): Promise<{ url: string }> => {
  if (!canPayAgain(stateOf(order))) {
    throw refuse(
      409,
      'store.refusals.notAwaitingPayment',
      'This order is not waiting to be paid again.',
    )
  }
  // The lapse job runs once this time has come and does not see a page
  // opened while it works, so none is opened from then on.
  if (payAgainOver(order.payment?.payAgainBy)) {
    throw refuse(
      409,
      'store.refusals.payAgainOver',
      'The time to pay for this order again is over.',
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
  if (last?.status === 'pending' && last.stripe?.checkoutSessionID) {
    const current = await stripe.checkout.sessions
      .retrieve(last.stripe.checkoutSessionID)
      .catch(() => null)
    if (current?.status === 'open' && current.url) return { url: current.url }
  }

  // The same Stripe customer the hold was on; made for an account if
  // somehow none was. A guest pays as Stripe's guest, at the order's address.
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
  const transaction = (await req.payload.create({
    collection: TRANSACTIONS_SLUG,
    data: {
      amount: total,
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
      stripe: { customerID: stripeCustomerId },
    } as never,
    overrideAccess: true,
    req,
  })) as Transaction
  const metadata = {
    orderID: String(order.id),
    customer: user?.publicId ?? '',
    ...(order.fulfillmentMethod
      ? { fulfillment: order.fulfillmentMethod }
      : {}),
    paymentType: 'store',
    transactionID: String(transaction.id),
    ...(revenueLocation ? { location: revenueLocation } : {}),
    // The app's mark, so another app sharing the Stripe account leaves the
    // session alone.
    ...stripeSiteMark(req.payload).metadata,
  }
  const pageLocale = isSiteLocale(req.payload, locale)
    ? locale
    : defaultLocaleOf(req.payload)
  const returnTo = payAgainReturn(
    req.payload,
    order,
    pageLocale,
    order.customer ? null : key,
  )
  const session = await stripe.checkout.sessions.create({
    cancel_url: returnTo,
    ...(stripeCustomerId
      ? { customer: stripeCustomerId }
      : order.customerEmail
        ? { customer_email: order.customerEmail }
        : {}),
    line_items: [
      {
        price_data: {
          currency: orderCurrencyOf(order, req.payload).toLowerCase(),
          product_data: {
            name: await stripeLineOf(
              req.payload,
              pageLocale,
              orderNumberOf(order.id),
            ),
          },
          unit_amount: total,
        },
        quantity: 1,
      },
    ],
    metadata,
    mode: 'payment',
    payment_intent_data: { metadata },
    // A card, whatever the shared Dashboard enables: the store has no
    // state for a payment that settles days later, and a bank debit left
    // `processing` would lapse the order while the money is still coming.
    allowed_payment_method_types: ['card'],
    success_url: `${returnTo}&session_id={CHECKOUT_SESSION_ID}`,
  })
  if (!session.url) {
    throw refuse(
      502,
      'store.refusals.paymentPageFailed',
      'Stripe did not return a payment page.',
    )
  }
  await req.payload.update({
    collection: TRANSACTIONS_SLUG,
    data: {
      stripe: { checkoutSessionID: session.id, customerID: stripeCustomerId },
    },
    depth: 0,
    id: transaction.id,
    overrideAccess: true,
    req,
  })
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
  return { url: session.url }
}

/**
 * Marks an order paid again, once: the transaction is locked so the
 * browser's report and Stripe's webhook, arriving together, record one
 * payment and send one set of emails, queued in the same database
 * transaction. An order no longer waiting to be paid again (already paid,
 * cancelled, or lapsed) is left as it is.
 */
export const recordPayAgain = async ({
  payment,
  paymentIntentId,
  req,
  transaction,
}: {
  payment: PaymentSummary
  paymentIntentId: string
  req: PayloadRequest
  transaction: Transaction
}): Promise<'paid' | 'skipped'> => {
  const orderId = idOf(transaction.order)
  if (!orderId) return 'skipped'
  return withTransaction(req, async () => {
    await lockTransaction(req, transaction.id)
    const order = (await req.payload.findByID({
      collection: ORDERS_SLUG,
      depth: 0,
      id: orderId,
      overrideAccess: true,
      req,
    })) as Order
    if (!canPayAgain(stateOf(order))) return 'skipped'
    const paid = (await req.payload.update({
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
      data: {
        status: 'succeeded',
        stripe: { ...transaction.stripe, paymentIntentID: paymentIntentId },
      },
      depth: 0,
      id: transaction.id,
      overrideAccess: true,
      req,
    })
    // A refund or dispute that came first found no payment to mark.
    await applyRefundsAndDisputes({
      paymentId: paymentIntentId,
      processor: 'stripe',
      req,
    })
    await tellCustomer(req.payload, paid, { kind: 'paid' }, req)
    await tellStaff(req.payload, paid, { kind: 'paid' }, req)
    return 'paid'
  })
}

/**
 * Records a payment made again, from the session the browser comes back
 * from Stripe's page with: the server asks Stripe, never the browser,
 * whether it went through. The session must be one opened for this order.
 */
export const confirmPayAgain = async ({
  order,
  req,
  sessionId,
}: {
  order: Order
  req: PayloadRequest
  sessionId: string
}): Promise<'paid' | 'skipped'> => {
  const transaction = (await req.payload.findOne({
    collection: TRANSACTIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    where: {
      and: [
        { order: { equals: order.id } },
        { 'stripe.checkoutSessionID': { equals: sessionId } },
      ],
    },
  })) as Transaction | null
  if (!transaction) {
    throw refuse(
      404,
      'store.refusals.noPaymentStarted',
      'No payment was started for this order.',
    )
  }
  const stripe = storeStripe.client(req.payload)
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['payment_intent.latest_charge'],
  })
  const paymentIntent = intentOfSession(session)
  if (!paymentIntent || !isHeldOrPaid(paymentIntent.status)) {
    throw refuse(
      402,
      'store.refusals.paymentIncomplete',
      'The payment has not completed.',
    )
  }
  return recordPayAgain({
    payment: await paymentSummaryOf(stripe, paymentIntent),
    paymentIntentId: paymentIntent.id,
    req,
    transaction,
  })
}
