import type { Payload } from 'payload'

import {
  formatMessage,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { idOf } from '@pravahaone/shared'

import { orderNumberOf } from '../lib/orders'
import type { Quote } from '../lib/pricing'
import { storeMessages, type StoreMessages } from '../messages'
import type { Cart, Coupon, Order } from '../types'

export { orderNumberOf }

/**
 * Returns the order's line on Stripe's page, in the language of the page the
 * customer came from: "Order", or "Order 1042" once it has a number. The
 * app's name is a value the app's own wording may use.
 */
export const stripeLineOf = async (
  payload: Payload,
  locale: string,
  number?: string,
): Promise<string> => {
  const { site } = await siteEmailContext(payload, locale)
  const strings = ((await storeMessages(locale)) as StoreMessages).store
    .checkout
  return formatMessage(locale, number ? strings.numberedLine : strings.line, {
    number: number ?? '',
    site: site.name,
  })
}

/** The `lines` group an order and its transaction carry, from a quote. */
export type OrderLines = NonNullable<Order['lines']>

/**
 * Freezes a quote as the lines an order records: the same numbers the
 * customer saw, with the coupon a coupon line redeemed. Only a quote with
 * a total can be frozen; the caller refuses the others.
 */
export const linesOf = (
  quote: Quote & { total: number },
  coupon?: Coupon | null,
): OrderLines => ({
  subtotal: quote.subtotal,
  total: quote.total,
  discounts: quote.discounts.map((discount) => ({
    kind: discount.kind,
    label: discount.label,
    amount: discount.amount,
    percent: discount.percent,
    coupon: discount.kind === 'coupon' && coupon ? coupon.id : undefined,
  })),
  tax: { rate: quote.tax.rate, amount: quote.tax.amount },
  shipping: {
    label:
      quote.shipping.available && !quote.shipping.pickup
        ? quote.shipping.label
        : undefined,
    amount: quote.shipping.available ? quote.shipping.amount : undefined,
    weight: quote.weight,
  },
})

/** The lines as a mail lists them: the subtotal, then every non-zero adjustment. */
export const mailLinesOf = (
  lines: OrderLines,
): { label: string; amount: number }[] => [
  { label: 'Subtotal', amount: lines.subtotal ?? 0 },
  ...(lines.discounts ?? []).map((discount) => ({
    label:
      discount.kind === 'coupon' ? `Coupon ${discount.label}` : discount.label,
    amount: -discount.amount,
  })),
  ...(lines.tax?.amount
    ? [{ label: `Tax (${lines.tax.rate ?? 0}%)`, amount: lines.tax.amount }]
    : []),
  ...(lines.shipping?.amount
    ? [
        {
          label: lines.shipping.label || 'Shipping',
          amount: lines.shipping.amount,
        },
      ]
    : []),
]

/**
 * Returns a cart's lines as an order or transaction records them: ids and
 * quantities.
 */
export const itemsOf = (cart: Pick<Cart, 'items'>) =>
  (cart.items ?? []).map((item) => ({
    product: idOf(item.product),
    quantity: item.quantity,
    ...(idOf(item.variant) ? { variant: idOf(item.variant) } : {}),
  }))
