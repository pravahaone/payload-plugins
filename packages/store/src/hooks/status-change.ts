import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'

import { sumPaymentEntries } from '@pravahaone/payload-payment/lib'

import type { CancelledMoney } from '../api/orders'
import { canPayAgain, isMoneyTaken } from '../lib/hold'
import { recordCouponRedemptions } from '../payments/coupon-hold'
import {
  closePayAgainPayments,
  getState,
  settleCancellation,
  sendOrderUpdate,
  sendStaffUpdate,
} from '../payments/hold'
import type { Order } from '../types'

/**
 * The request context key for what a status set by hand did to the order's
 * money, for the email after the save.
 */
const CANCELLED_BY_STATUS = 'pravaha.store.cancelledByStatus'

/**
 * Takes the money steps of a status that staff set by hand in the admin
 * panel, and keeps the status where the money is. `cancelled` releases the
 * hold or refunds the charge (`settleCancellation`), and on a declined order
 * closes its pages to pay again and gives its coupon uses back; an order whose money a
 * person must give back first (a charge, or payments recorded on it) is not
 * cancelled here. `completed` needs the money taken, and `refunded` a
 * payment already refunded. An order cancelled or refunded stays so: its
 * money and its stock went back, and set going again it would ship unpaid. A
 * save by no person (a webhook, a job) or one that changes the payment
 * itself is the plugin's own, and is left alone.
 */
export const settleStatusChange: CollectionBeforeChangeHook<Order> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (
    operation !== 'update' ||
    !req.user ||
    !originalDoc ||
    !data.status ||
    data.status === originalDoc.status
  ) {
    return data
  }
  if (originalDoc.status === 'cancelled' || originalDoc.status === 'refunded') {
    // server-string: staff saving an order in the panel, worded there by req.t
    throw new APIError(req.t('store:orders.statusEnded' as never), 409)
  }
  const paying = originalDoc.payment?.status
  if (data.payment?.status && data.payment.status !== paying) return data
  if (data.status === 'cancelled' && canPayAgain(getState(originalDoc))) {
    // A declined order, as the lapse job cancels it: its pages to pay again
    // closed, and its coupon uses given back.
    if (!(await closePayAgainPayments(req.payload, originalDoc, req))) {
      // server-string: staff saving an order in the panel, worded there by req.t
      throw new APIError(req.t('store:orders.refundBeforeCancel' as never), 409)
    }
    await recordCouponRedemptions(req, originalDoc.lines, -1)
    req.context[CANCELLED_BY_STATUS] = 'none'
    return data
  }
  if (data.status === 'cancelled') {
    const settled = await settleCancellation(req.payload, originalDoc, req)
    if (!settled) {
      const kept =
        isMoneyTaken(paying) ||
        sumPaymentEntries(originalDoc.payment?.entries) > 0
      if (!kept) return data
      // server-string: staff saving an order in the panel, worded there by req.t
      throw new APIError(req.t('store:orders.refundBeforeCancel' as never), 409)
    }
    req.context[CANCELLED_BY_STATUS] = settled.money
    return { ...data, payment: settled.payment }
  }
  if (data.status === 'completed' && !isMoneyTaken(paying)) {
    const key =
      paying === 'authorized' || paying === 'due'
        ? 'store:orders.paymentStillOpen'
        : 'store:orders.notPaid'
    // server-string: staff saving an order in the panel, worded there by req.t
    throw new APIError(req.t(key as never), 409)
  }
  if (data.status === 'refunded' && paying !== 'refunded') {
    // server-string: staff saving an order in the panel, worded there by req.t
    throw new APIError(req.t('store:orders.refundFirst' as never), 409)
  }
  return data
}

/**
 * Tells the customer and staff of an order a status set by hand cancelled,
 * in the save's database transaction: the emails wait on the mail queue for
 * its commit, and none is sent when the save rolls back.
 */
export const sendManualCancellationNotice: CollectionAfterChangeHook<
  Order
> = async ({ doc, req }) => {
  const money = req.context[CANCELLED_BY_STATUS] as CancelledMoney | undefined
  if (!money) return doc
  delete req.context[CANCELLED_BY_STATUS]
  await sendOrderUpdate(req.payload, doc, { kind: 'cancelled', money }, req)
  await sendStaffUpdate(req.payload, doc, { kind: 'cancelled', money }, req)
  return doc
}
