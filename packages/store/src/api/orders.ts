import type { PaymentReportView } from '@pravahaone/payload-payment/api'
import { docsOf, read, send, type Outcome } from '@pravahaone/shared'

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
    /** What has been refunded of the payment, in the smallest unit of the currency. */
    refundedAmount?: null | number
    /** The payment the customer says they sent ahead, while it waits for the bank. */
    report?: null | number | PaymentReportView | string
    status?: null | PaymentStatus
  }
  pickupLocation?: null | string | { name?: null | string }
  shippingAddress?: null | {
    addressLine1?: null | string
    addressLine2?: null | string
    city?: null | string
    company?: null | string
    country?: null | string
    firstName?: null | string
    lastName?: null | string
    postalCode?: null | string
    state?: null | string
  }
  status?: 'cancelled' | 'completed' | 'processing' | 'refunded' | null
}

/** What a cancellation did with the money: nothing yet taken, a hold released, or a charge refunded. */
export type CancelledMoney = 'none' | 'refunded' | 'released'

/** The customer's orders, newest first, or nothing where the server did not answer well. */
export const ordersOf = (userId: number | string): Promise<null | OrderRow[]> =>
  docsOf<OrderRow>(
    `/${ORDERS_SLUG}?where[customer][equals]=${encodeURIComponent(String(userId))}&depth=1&limit=0&sort=-createdAt`,
  )

/**
 * A guest's order, opened by its link's key, as the list reads an order;
 * nothing where the server did not answer well.
 */
export const guestOrderOf = (
  orderId: number | string,
  key: string,
): Promise<null | OrderRow> =>
  read<OrderRow>(
    `/${ORDERS_SLUG}/${encodeURIComponent(String(orderId))}/view?key=${encodeURIComponent(key)}`,
  )

/**
 * Cancel an order of the customer's that is still pending, a guest's by
 * its link's `key`; the answer says what became of the money.
 */
export const cancelOrder = (
  orderId: number | string,
  key?: string,
): Promise<Outcome<{ money: CancelledMoney }>> =>
  send(`/${ORDERS_SLUG}/${orderId}/cancel`, 'POST', key ? { key } : undefined)

/**
 * Open the payment a customer makes again after their hold declined, a
 * guest by its link's `key`; the answer is the Stripe page to go to, which
 * returns to the order in `locale`.
 */
export const payAgain = (
  orderId: number | string,
  locale: string,
  key?: string,
): Promise<Outcome<{ url?: string }>> =>
  send(`/${ORDERS_SLUG}/${orderId}/pay-again`, 'POST', { key, locale })

/**
 * Record the order a member's Checkout session paid for, by the session
 * Stripe's page returned with; the account finds the transaction, so no
 * cart is needed in the browser.
 */
export const confirmMemberOrder = (
  sessionID: string,
): Promise<Outcome<{ orderID?: number | string; orderKey?: string }>> =>
  send('/payments/stripe/confirm-order', 'POST', { sessionID })

/**
 * Reports the payment made again, by the Checkout session Stripe's page
 * returned with; the server checks it with Stripe and records it once.
 */
export const markPaid = (
  orderId: number | string,
  sessionID: string,
  key?: string,
): Promise<Outcome<{ outcome: string }>> =>
  send(`/${ORDERS_SLUG}/${orderId}/paid`, 'POST', { key, sessionID })
