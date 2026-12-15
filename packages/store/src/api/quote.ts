import { postJson } from '@pravahaone/shared'

import type { FulfillmentRequest } from '../lib/fulfillment'
import type { CouponRefusal, Quote } from '../lib/pricing'

/** The quote endpoint's answer: the priced lines and the coupon's standing. */
export type QuoteResponse = {
  coupon: null | { code: string; kind: 'fixed' | 'percent'; value: number }
  couponRefusal: CouponRefusal | null
  /** Whether the order may be paid when it is collected. */
  payAtPickup?: boolean
  quote: Quote
}

/**
 * Fetches the price of a cart as it would be ordered, with the fulfillment
 * chosen and the coupon code entered, if any: the signed-in customer's own
 * cart, or a guest's named by its id and the secret it was opened with. A
 * refusal rejects with the server's answer as the error's message, for the
 * page to word; an aborted request rejects, as `fetch` does, for the caller
 * to ignore.
 */
export const fetchCartQuote = async ({
  cartID,
  coupon,
  fulfillment,
  locale,
  secret,
  signal,
}: {
  /** The cart the page shows; else a signed-in customer's latest. */
  cartID?: number | string
  coupon?: null | string
  fulfillment: FulfillmentRequest
  /** The page's language, which a shipping rate's label is read in. */
  locale: string
  /** The guest cart's secret. */
  secret?: string
  signal?: AbortSignal
}): Promise<QuoteResponse> => {
  const priced = await postJson<QuoteResponse>(
    `/carts/quote?locale=${encodeURIComponent(locale)}`,
    'POST',
    { cartID, coupon: coupon || null, fulfillment, secret },
    { signal },
  )
  if (!priced.ok) throw new Error(JSON.stringify(priced.refused))
  return priced.result
}
