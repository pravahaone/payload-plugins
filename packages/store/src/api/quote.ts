import { send } from '@pravahaone/shared'

import type { FulfillmentRequest } from '../lib/fulfillment'
import type { CouponRefusal, Quote } from '../lib/pricing'

/** What the quote endpoint answers: the lines the server priced, the coupon as it stands, and whether the order may be paid when collected. */
export type QuoteResponse = {
  coupon: null | { code: string; kind: 'fixed' | 'percent'; value: number }
  couponRefusal: CouponRefusal | null
  /** Whether the order may be paid when it is collected. */
  payAtPickup?: boolean
  quote: Quote
}

/**
 * A cart priced as it would be ordered: with the fulfillment chosen and the
 * coupon code entered, if any. The signed-in customer's own, or a guest's
 * named by its id and the secret the cart was opened with. A refusal
 * rejects with the server's answer as the error's message, for the page
 * to word; an aborted request rejects, as `fetch` does, for the caller
 * to ignore.
 */
export const quoteCart = async ({
  cartID,
  coupon,
  fulfillment,
  locale,
  secret,
  signal,
}: {
  /** The cart the page shows; a signed-in customer's latest where none is named. */
  cartID?: number | string
  coupon?: null | string
  fulfillment: FulfillmentRequest
  /** The page's language, which a shipping rate's label is read in. */
  locale: string
  /** The guest cart's secret. */
  secret?: string
  signal?: AbortSignal
}): Promise<QuoteResponse> => {
  const priced = await send<QuoteResponse>(
    `/carts/quote?locale=${encodeURIComponent(locale)}`,
    'POST',
    { cartID, coupon: coupon || null, fulfillment, secret },
    { signal },
  )
  if (!priced.ok) throw new Error(JSON.stringify(priced.refused))
  return priced.result
}
