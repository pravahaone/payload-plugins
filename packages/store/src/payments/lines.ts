import { idOf } from '@pravahaone/shared'

import { orderNumberOf } from '../lib/orders'
import type { Quote } from '../lib/pricing'
import type { Cart, Coupon, Order } from '../types'

export { orderNumberOf }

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
