import type { Payload, PayloadRequest } from 'payload'

import {
  formatMessage,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { getId } from '@pravahaone/shared'

import {
  getStoreEmailMessages,
  type StoreEmailMessages,
} from '../email/messages'
import { formatOrderNumber } from '../lib/orders'
import type { Quote } from '../lib/pricing'
import { getStoreMessages, type StoreMessages } from '../messages'
import { PRODUCTS_SLUG, VARIANTS_SLUG } from '../slugs'
import type { Cart, Coupon, Order } from '../types'

export { formatOrderNumber }

/**
 * Returns the order's line on Stripe's page, in the language of the page the
 * customer came from: "Order", or "Order 1042" once it has a number. The
 * app's name is a value the app's own wording may use.
 */
export const buildStripeLine = async (
  payload: Payload,
  locale: string,
  number?: string,
): Promise<string> => {
  const { site } = await buildSiteEmailContext(payload, locale)
  const strings = ((await getStoreMessages(locale)) as StoreMessages).store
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
export const buildOrderLines = (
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
  tax: {
    amount: quote.tax.amount,
    included: quote.tax.included,
    rate: quote.tax.rate,
  },
  shipping: {
    label:
      quote.shipping.available && !quote.shipping.pickup
        ? quote.shipping.label
        : undefined,
    amount: quote.shipping.available ? quote.shipping.amount : undefined,
    weight: quote.weight,
  },
})

/**
 * Returns the lines as a mail lists them, in `locale`: the subtotal, then
 * every non-zero adjustment. A volume discount is worded from its
 * percentage, as the page words it; a shipping rate keeps its own label,
 * as the app's config gives it in the language the order was placed in. A
 * percentage is written as `formatting` writes numbers (the locale the
 * mail's amounts use), with every decimal the rate has.
 */
export const buildMailLines = (
  lines: OrderLines,
  locale: string,
  {
    formatting = locale,
    words = getStoreEmailMessages(locale).lines,
  }: { formatting?: string; words?: StoreEmailMessages['lines'] } = {},
): { label: string; amount: number }[] => {
  const number = new Intl.NumberFormat(formatting, {
    maximumFractionDigits: 20,
  })
  const rate = lines.tax?.rate
  return [
    { label: words.subtotal, amount: lines.subtotal ?? 0 },
    ...(lines.discounts ?? []).map((discount) => ({
      label:
        discount.kind === 'coupon'
          ? formatMessage(locale, words.coupon, { label: discount.label })
          : typeof discount.percent === 'number'
            ? formatMessage(locale, words.volume, {
                percent: number.format(discount.percent),
              })
            : discount.label,
      amount: -discount.amount,
    })),
    ...(lines.tax?.amount
      ? [
          {
            label:
              typeof rate === 'number'
                ? formatMessage(
                    locale,
                    lines.tax.included ? words.taxIncludedRate : words.taxRate,
                    { rate: number.format(rate) },
                  )
                : lines.tax.included
                  ? words.taxIncluded
                  : words.tax,
            amount: lines.tax.amount,
          },
        ]
      : []),
    ...(lines.shipping?.amount
      ? [
          {
            label: lines.shipping.label || words.shipping,
            amount: lines.shipping.amount,
          },
        ]
      : []),
  ]
}

/**
 * Returns a cart's lines as an order or transaction records them: ids and
 * quantities.
 */
export const getItems = (cart: Pick<Cart, 'items'>) =>
  (cart.items ?? []).map((item) => ({
    product: getId(item.product),
    quantity: item.quantity,
    ...(getId(item.variant) ? { variant: getId(item.variant) } : {}),
  }))

/**
 * Returns the titles of the documents of a collection that an order's items
 * name, by id.
 */
const getItemTitles = async (
  payload: Payload,
  collection: typeof PRODUCTS_SLUG | typeof VARIANTS_SLUG,
  ids: (null | number | string | undefined)[],
  req?: PayloadRequest,
): Promise<Map<string, string>> => {
  const wanted = ids.filter((id): id is number | string => Boolean(id))
  if (wanted.length === 0) return new Map()
  const { docs } = await payload.find({
    collection,
    depth: 0,
    limit: wanted.length,
    pagination: false,
    req,
    select: { title: true },
    where: { id: { in: wanted } },
    overrideAccess: true,
  })
  return new Map(
    (docs as { id: number | string; title?: null | string }[]).map((doc) => [
      String(doc.id),
      doc.title ?? '',
    ]),
  )
}

/**
 * Returns an order's items as its emails list them: the variant's title
 * where the item is one ("T-shirt — Large", the product's title and its
 * options), else the product's, and the quantity; null where neither is
 * found, for the email to word in its own language.
 */
export const buildMailItems = async (
  payload: Payload,
  items: Order['items'],
  req?: PayloadRequest,
): Promise<{ quantity: number; title: null | string }[]> => {
  const [products, variants] = await Promise.all([
    getItemTitles(
      payload,
      PRODUCTS_SLUG,
      (items ?? []).map((item) => getId(item.product)),
      req,
    ),
    getItemTitles(
      payload,
      VARIANTS_SLUG,
      (items ?? []).map((item) => getId(item.variant)),
      req,
    ),
  ])
  return (items ?? []).map((item) => ({
    quantity: item.quantity,
    title:
      variants.get(String(getId(item.variant))) ||
      products.get(String(getId(item.product))) ||
      null,
  }))
}
