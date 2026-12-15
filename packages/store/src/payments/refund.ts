// server-strings: staff — a refund is made from the admin panel, by whoever manages orders
import { APIError } from 'payload'
import type { Endpoint, PayloadRequest } from 'payload'

import { applyRefundsAndDisputes } from '@pravahaone/payload-payment'
import { readJsonBody } from '@pravahaone/shared/payload'

import { canManageOrders } from '../access/predicates'
import { getTotal } from '../lib/orders'
import type { Order } from '../types'
import { storeStripe, getTransaction, transitionOrder } from './hold'

/**
 * Refunds `amount` of an order paid by card, as staff ask from the admin
 * panel: the whole of what is left, or a part. Stripe makes the refund,
 * and the order records it through the payment plugin's reading of the
 * charge (`applyRefundsAndDisputes`), the way a refund made in Stripe's
 * dashboard is recorded when its event arrives; that event then changes
 * nothing. The order stays locked throughout, so two refunds asked at once
 * are made one after the other, each against what is left.
 */
const refundOrder = async ({
  amount,
  orderId,
  req,
}: {
  amount: number
  orderId: number | string
  req: PayloadRequest
}): Promise<void> => {
  await transitionOrder(
    req.payload,
    orderId,
    req,
    async (order: Order, req) => {
      const status = order.payment?.status
      if (status !== 'paid' && status !== 'partiallyRefunded') {
        throw new APIError(
          status === 'authorized'
            ? 'The card is only held, not charged: cancel the order to release the hold.'
            : 'Only an order paid by card can be refunded here.',
          409,
        )
      }
      const left = getTotal(order) - (order.payment?.refundedAmount ?? 0)
      if (!Number.isInteger(amount) || amount < 1 || amount > left) {
        throw new APIError(
          `The amount must be a whole number from 1 to ${left}, in the smallest unit of the currency.`,
          400,
        )
      }
      const intentId = (await getTransaction(req.payload, order))?.stripe
        ?.paymentIntentID
      if (!intentId) {
        throw new APIError('This order was not paid through Stripe.', 409)
      }
      await storeStripe.client(req.payload).refunds.create(
        { amount, payment_intent: intentId },
        {
          idempotencyKey: `refund-order-${order.id}-${order.payment?.refundedAmount ?? 0}-${amount}`,
        },
      )
      await applyRefundsAndDisputes({
        paymentId: intentId,
        processor: 'stripe',
        req,
      })
      return null
    },
  )
}

/**
 * The `POST /api/orders/:id/refund` endpoint, by which whoever manages
 * orders refunds an `amount` of an order paid by card, in the smallest unit
 * of its currency.
 */
export const refundOrderEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/refund',
  handler: async (req) => {
    if (!req.user || !canManageOrders({ req })) {
      throw new APIError('Only staff who manage orders may refund one.', 403)
    }
    const id = req.routeParams?.id
    if (typeof id !== 'string' || !id) throw new APIError('Which order?', 400)
    const body = await readJsonBody<{ amount?: unknown }>(req)
    await refundOrder({ amount: Number(body?.amount), orderId: id, req })
    const order = (await req.payload.findByID({
      collection: 'orders',
      depth: 0,
      id,
      overrideAccess: true,
      req,
      select: { payment: { refundedAmount: true, status: true } },
    })) as Order
    // answer: what has been refunded of the order now, and where its payment stands
    return Response.json({
      refundedAmount: order.payment?.refundedAmount ?? 0,
      status: order.payment?.status,
    })
  },
}
