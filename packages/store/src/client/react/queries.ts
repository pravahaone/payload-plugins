'use client'

import {
  keepPreviousData,
  skipToken,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { answered } from '@pravahaone/shared'

import { guestOrderOf, ordersOf } from '../../api/orders'
import { quoteCart } from '../../api/quote'
import type { FulfillmentRequest } from '../../lib/fulfillment'
import { ORDERS_SLUG } from '../../slugs'

type UserId = number | string

/**
 * The input of {@link useCartQuote}: the cart as it stands and what the buyer
 * chose at checkout.
 */
export type QuoteRequest = {
  /**
   * The cart as it stands; part of the query key, since its lines change the
   * price.
   */
  cart: unknown
  /** The id of the cart the page shows; a guest's cart needs `secret` too. */
  cartID?: number | string
  coupon?: null | string
  fulfillment: FulfillmentRequest
  locale: string
  secret?: string
}

/**
 * The cart priced as it would be ordered; the last price stays on screen
 * (`isPlaceholderData`) while the next is read, and nothing is asked
 * without a request. A refusal is the query's error, and is not asked
 * again; a network failure is.
 */
export const useCartQuote = (request: null | QuoteRequest) =>
  useQuery({
    placeholderData: keepPreviousData,
    retry: (count, error) => error instanceof TypeError && count < 3,
    queryFn: request
      ? ({ signal }) =>
          quoteCart({
            cartID: request.cartID,
            coupon: request.coupon,
            fulfillment: request.fulfillment,
            locale: request.locale,
            secret: request.secret,
            signal,
          })
      : skipToken,
    queryKey: ['/carts/quote', request],
  })

/**
 * The customer's orders, newest first: `failed` where the server did not
 * answer (the list already shown is kept), and `refresh()` after a change.
 */
export const useOrders = (userId: UserId) => {
  const queryClient = useQueryClient()
  const queryKey = [`/${ORDERS_SLUG}`, userId]
  const { data, isError } = useQuery({
    queryFn: () => answered(ordersOf(userId)),
    queryKey,
  })
  return {
    failed: isError,
    orders: data ?? null,
    refresh: () => queryClient.invalidateQueries({ queryKey }),
  }
}

/**
 * Returns a guest's order, opened by its link's key, in the shape of
 * {@link useOrders}: a list of the one order, `failed` when the server did
 * not answer, and `refresh()` to call after a change.
 */
export const useGuestOrder = (orderId: string, key: string) => {
  const queryClient = useQueryClient()
  const queryKey = [`/${ORDERS_SLUG}/${orderId}/view`, key]
  const { data, isError } = useQuery({
    queryFn: () => answered(guestOrderOf(orderId, key)),
    queryKey,
    // A key the server refused is not asked again; a network failure, which
    // `fetch` rejects with a `TypeError`, is.
    retry: (count, error) => error instanceof TypeError && count < 3,
  })
  return {
    failed: isError,
    orders: data ? [data] : null,
    refresh: () => queryClient.invalidateQueries({ queryKey }),
  }
}
