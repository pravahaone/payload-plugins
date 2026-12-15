'use client'

import {
  keepPreviousData,
  skipToken,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { requireFetchResult } from '@pravahaone/shared'

import { fetchGuestOrder, fetchOrders } from '../../api/orders'
import { fetchCartQuote } from '../../api/quote'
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
 * Prices the cart as it would be ordered. The last price stays on screen
 * (`isPlaceholderData`) while the next is read, and nothing is requested
 * while `request` is null. A refusal is the query's error and is not
 * retried; a network failure is.
 */
export const useCartQuote = (request: null | QuoteRequest) =>
  useQuery({
    placeholderData: keepPreviousData,
    retry: (count, error) => error instanceof TypeError && count < 3,
    queryFn: request
      ? ({ signal }) =>
          fetchCartQuote({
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
 * Returns the customer's orders, newest first, with `failed` when the server
 * did not answer (the list already shown is kept) and `refresh()` to call
 * after a change.
 */
export const useOrders = (userId: UserId) => {
  const queryClient = useQueryClient()
  const queryKey = [`/${ORDERS_SLUG}`, userId]
  const { data, isError } = useQuery({
    queryFn: () => requireFetchResult(fetchOrders(userId)),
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
    queryFn: () => requireFetchResult(fetchGuestOrder(orderId, key)),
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
