import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import { APIError } from 'payload'

import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import { PICKUP_PAYMENT_METHOD } from '../lib/hold'
import { CARTS_SLUG, TRANSACTIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import type { Cart, Transaction } from '../types'
import { getOrderKey, canPlaceOrder, recordOrder } from './confirm'
import { assertCouponApplies } from './coupon-hold'
import { storeStripe } from './hold'
import {
  validateCheckoutRequest,
  priceCheckout,
  getPendingTransaction,
  assertCartNotOrdered,
} from './initiate'

/**
 * Returns the ecommerce plugin payment adapter for paying when the order is
 * collected, beside the Stripe one: no PaymentIntent, a transaction left
 * `pending`, an order whose payment is `due`. Offered only when the order is
 * collected in person, and refused here otherwise, whatever a page sent.
 * `initiatePayment` prices the cart exactly as the estimate did and records
 * the transaction the order is written from; `confirmOrder` writes the
 * order, once, for the customer whose transaction it is. What makes it paid
 * is the payments staff record on the order, not anything here.
 */
export const pickupAdapter = (currencyCode: string): PaymentAdapter => ({
  name: PICKUP_PAYMENT_METHOD,
  // Typed as a string; read only as the label of the transactions' select
  // option, which Payload resolves.
  label: tr('store:pickup.label') as never,
  endpoints: [],
  group: {
    name: PICKUP_PAYMENT_METHOD,
    type: 'group',
    admin: {
      condition: (data) => data?.paymentMethod === PICKUP_PAYMENT_METHOD,
      description: tr('store:pickup.description'),
    },
    fields: [
      {
        name: 'agreedAt',
        type: 'date',
        // When the buyer agreed to pay at pickup: the checkout writes it,
        // and no request sets or rewrites it.
        access: { create: () => false, update: () => false },
        admin: { readOnly: true },
      },
    ],
  },

  initiatePayment: async ({ data, req, transactionsSlug = 'transactions' }) => {
    const {
      buyer,
      request,
      resolved: { fulfillment, location },
      terms,
      user,
    } = await validateCheckoutRequest({ body: req.data, req })
    if (fulfillment.method !== 'pickup') {
      throw createRefusalError(
        400,
        'store.refusals.payAtPickupNeedsPickup',
        'Only an order you collect can be paid when you collect it.',
      )
    }
    // The cart as the plugin shapes it: an app with no generated types gets
    // the fallback rather than the ecommerce plugin's default cart.
    const cart = data.cart as unknown as Cart
    const cartId = String(cart.id)
    const { priced, record: common } = await priceCheckout({
      buyer,
      cartId,
      currencyCode,
      customerId: user ? String(user.id) : null,
      fulfillment,
      location,
      req,
      request,
      terms,
    })

    // The coupon's hold and the transaction that carries it are written
    // together, under the cart's lock: a checkout still writing its own
    // is waited for.
    return withTransaction(req, async () => {
      await lockRow(req, { collection: CARTS_SLUG, id: cartId })
      await assertCartNotOrdered(req, cartId)
      await assertCouponApplies(req, priced, {
        cartId,
        entered: Boolean(request.coupon?.trim()),
      })
      // A Stripe page the cart left open could still be paid and make a
      // second order of it; one paid already is refused when recorded.
      const card = await getPendingTransaction(
        req,
        transactionsSlug,
        cartId,
        'stripe',
      )
      if (card?.stripe?.checkoutSessionID) {
        await storeStripe
          .client(req.payload)
          .checkout.sessions.expire(card.stripe.checkoutSessionID)
          .catch(() => undefined)
      }
      const record = {
        ...common,
        paymentMethod: PICKUP_PAYMENT_METHOD,
        pickup: { agreedAt: new Date().toISOString() },
      }
      // One pending transaction per cart, repriced in place when the
      // customer changes their mind before placing the order.
      const pending = await getPendingTransaction(
        req,
        transactionsSlug,
        cartId,
        PICKUP_PAYMENT_METHOD,
      )
      const transaction = pending
        ? await req.payload.update({
            collection: transactionsSlug as 'transactions',
            data: record as never,
            id: pending.id,
            req,
            overrideAccess: true,
          })
        : await req.payload.create({
            collection: transactionsSlug as 'transactions',
            data: record as never,
            req,
            overrideAccess: true,
          })
      return {
        message: 'Order ready to place',
        transactionID: transaction.id,
      }
    })
  },

  confirmOrder: async ({ data, req }) => {
    const transactionId = (data as { transactionID?: unknown }).transactionID
    if (
      typeof transactionId !== 'string' &&
      typeof transactionId !== 'number'
    ) {
      // server-string: a request no page sends
      throw new APIError('A transaction is required.', 400)
    }
    const transaction = (await req.payload
      .findByID({
        collection: TRANSACTIONS_SLUG,
        depth: 0,
        id: transactionId,
        req,
        overrideAccess: true,
      })
      .catch(() => null)) as null | Transaction
    if (
      !transaction ||
      // An app's generated types offer the method only where payment at
      // pickup is on, so the stored value is read as text.
      String(transaction.paymentMethod) !== PICKUP_PAYMENT_METHOD ||
      !(await canPlaceOrder(req, transaction, data))
    ) {
      throw createRefusalError(
        404,
        'store.refusals.noPaymentStarted',
        'No payment was started for this cart.',
      )
    }
    const order = await recordOrder({
      payment: { status: 'due' },
      paymentIntent: {
        amount: transaction.amount ?? 0,
        currency: transaction.currency ?? currencyCode,
      },
      req,
      transaction,
    })
    return {
      message: 'Order placed',
      orderID: order.id,
      ...getOrderKey(req, order),
      transactionID: transaction.id,
    }
  },
})
