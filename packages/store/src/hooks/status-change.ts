import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'

import type { CancelledMoney } from '../api/orders'
import { settleCancellation, tellCustomer, tellStaff } from '../payments/hold'
import type { Order } from '../types'

/**
 * The request context key for what a status set by hand did to the order's
 * money, for the email after the save.
 */
const CANCELLED_BY_STATUS = 'pravaha.store.cancelledByStatus'

/**
 * Takes the money steps of a status set by hand, as staff set it in the
 * panel: `cancelled` releases the hold or refunds the charge
 * (`settleCancellation`), and an order whose payment is still held or due
 * is not marked completed or refunded. A save by no person (a webhook, a
 * job) or one that moves the payment itself is the plugin's own, and is
 * left alone.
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
  const paying = originalDoc.payment?.status
  if (data.payment?.status && data.payment.status !== paying) return data
  if (data.status === 'cancelled') {
    const settled = await settleCancellation(req.payload, originalDoc, req)
    if (!settled) return data
    req.context[CANCELLED_BY_STATUS] = settled.money
    return { ...data, payment: settled.payment }
  }
  if (
    (data.status === 'completed' || data.status === 'refunded') &&
    (paying === 'authorized' || paying === 'due')
  ) {
    // server-string: staff saving an order in the panel, worded there by req.t
    throw new APIError(req.t('store:orders.paymentStillOpen' as never), 409)
  }
  return data
}

/** Tells the customer and staff of an order a status set by hand cancelled, once the save is made. */
export const tellStatusCancellation: CollectionAfterChangeHook<Order> = async ({
  doc,
  req,
}) => {
  const money = req.context[CANCELLED_BY_STATUS] as CancelledMoney | undefined
  if (!money) return doc
  delete req.context[CANCELLED_BY_STATUS]
  await tellCustomer(req.payload, doc, { kind: 'cancelled', money }, req)
  await tellStaff(req.payload, doc, { kind: 'cancelled', money })
  return doc
}
