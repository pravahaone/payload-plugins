import type { PaymentReportView } from '@pravahaone/payload-payment/api'
import {
  fetchDocuments,
  fetchJson,
  postJson,
  type Outcome,
} from '@pravahaone/shared'

import type { FulfillmentMethod, FulfillmentStatus } from '../lib/fulfillment'
import type { PaymentStatus } from '../lib/hold'
import { ORDERS_SLUG } from '../slugs'

/**
 * An order as the customer's list reads it, at depth 1: with the items'
 * titles and the pickup location's name.
 */
export type OrderRow = {
  amount?: null | number
  contactPhone?: null | string
  createdAt: string
  currency?: null | string
  fulfillment?: null | {
    status?: FulfillmentStatus | null
    trackingReference?: null | string
  }
  fulfillmentMethod?: FulfillmentMethod | null
  id: number | string
  /** What the buyer wrote to the store at checkout. */
  note?: null | string
  items?:
    | null
    | {
        product?: null | string | { title?: null | string }
        quantity: number
        variant?: null | string | { title?: null | string }
      }[]
  lines?: null | {
    discounts?:
      | null
      | {
          amount: number
          kind: string
          label: string
          percent?: null | number
        }[]
    shipping?: null | { amount?: null | number; label?: null | string }
    subtotal?: null | number
    tax?: null | {
      amount?: null | number
      /** Inside the prices, so not added to the total. */
      included?: boolean | null
      rate?: null | number
    }
    total?: null | number
  }
  payment?: null | {
    authorizedAt?: null | string
    captureBy?: null | string
    cardBrand?: null | string
    cardLast4?: null | string
    /** What was paid outside the processor, toward an order paid at pickup. */
    entries?: null | { amount: number }[]
    method?: null | string
    paidAt?: null | string
    payAgainBy?: null | string
    /** The amount refunded, in the smallest unit of the currency. */
    refundedAmount?: null | number
    /** A payment the customer reports sending ahead, until the bank has it. */
    report?: null | number | PaymentReportView | string
    status?: null | PaymentStatus
  }
  pickupLocation?: null | string | { name?: null | string }
  shippingAddress?: null | {
    country?: null | string
    dependentLocality?: null | string
    extendedAddress?: null | string
    locality?: null | string
    organization?: null | string
    postalCode?: null | string
    recipient?: null | string
    region?: null | string
    streetAddress?: null | string
  }
  status?: 'cancelled' | 'completed' | 'processing' | 'refunded' | null
}

/**
 * What a cancellation did with the money: nothing taken yet, a hold
 * released, or a charge refunded.
 */
export type CancelledMoney = 'none' | 'refunded' | 'released'

/**
 * Fetches the customer's orders, newest first, or null when the server did
 * not answer well.
 */
export const fetchOrders = (
  userId: number | string,
): Promise<null | OrderRow[]> =>
  fetchDocuments<OrderRow>(
    `/${ORDERS_SLUG}?where[customer][equals]=${encodeURIComponent(String(userId))}&depth=1&limit=0&sort=-createdAt`,
  )

/**
 * Fetches a guest's order, opened by its link's key, as the list reads an
 * order; null when the server did not answer well.
 */
export const fetchGuestOrder = (
  orderId: number | string,
  key: string,
): Promise<null | OrderRow> =>
  fetchJson<OrderRow>(
    `/${ORDERS_SLUG}/${encodeURIComponent(String(orderId))}/view?key=${encodeURIComponent(key)}`,
  )

/**
 * Cancels an order of the customer's that is still pending, a guest's by its
 * link's `key`; the answer says what became of the money.
 */
export const cancelOrder = (
  orderId: number | string,
  key?: string,
): Promise<Outcome<{ money: CancelledMoney }>> =>
  postJson(
    `/${ORDERS_SLUG}/${orderId}/cancel`,
    'POST',
    key ? { key } : undefined,
  )

/**
 * Opens the payment a customer makes again after their hold declined, a
 * guest by its link's `key`; the answer is the Stripe page to go to, which
 * returns to the order in `locale`.
 */
export const payOrderAgain = (
  orderId: number | string,
  locale: string,
  key?: string,
): Promise<Outcome<{ url?: string }>> =>
  postJson(`/${ORDERS_SLUG}/${orderId}/pay-again`, 'POST', { key, locale })

/**
 * Records the order a member's Checkout session paid for, by the session
 * Stripe's page returned with; the server finds the transaction by the
 * account, so no cart is needed in the browser.
 */
export const confirmMemberOrder = (
  sessionID: string,
): Promise<Outcome<{ orderID?: number | string; orderKey?: string }>> =>
  postJson('/payments/stripe/confirm-order', 'POST', { sessionID })

/**
 * Reports the payment made again, by the Checkout session Stripe's page
 * returned with; the server checks it with Stripe and records it once.
 */
export const confirmOrderPaidAgain = (
  orderId: number | string,
  sessionID: string,
  key?: string,
): Promise<Outcome<{ outcome: string }>> =>
  postJson(`/${ORDERS_SLUG}/${orderId}/paid`, 'POST', { key, sessionID })
