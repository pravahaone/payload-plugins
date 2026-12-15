import type { Payload, PayloadRequest } from 'payload'

import {
  createEmailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { getPaymentInstructions } from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getSiteCountry } from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { formatDelivery } from '../lib/delivery'
import { buildMailLines, type OrderLines } from '../payments/lines'
import type { Order } from '../types'
import { getStoreEmailMessages, type StoreEmailMessages } from './messages'
import { formatWithOrderNumber, type ShippedItem } from './order-shipped'

/** One priced line of the confirmation, as the mail lists it. */
type ConfirmationLine = { label: string; amount: string }

const Confirmation = ({
  context,
  customerName,
  delivery,
  items,
  lines,
  orderNumber,
  orderUrl,
  payAtPickup,
  strings,
  total,
}: {
  context: EmailContext
  customerName: string
  delivery: string
  items: ShippedItem[]
  lines: ConfirmationLine[]
  orderNumber: string
  orderUrl?: string
  /**
   * The ways to pay an order paid when it is collected, when the app gives
   * any.
   */
  payAtPickup: null | { label: string; text: string }[]
  strings: StoreEmailMessages
  total: string
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
  const locale = context.site.locale
  const copy = strings.confirmation
  const labels = strings.labels
  const subject = formatMessage(locale, copy.subject, { number: orderNumber })
  return (
    <Layout preview={subject}>
      <Heading>{copy.heading}</Heading>
      <Paragraph>
        {formatMessage(locale, strings.greeting, { name: customerName })}
      </Paragraph>
      <Paragraph>
        {formatWithOrderNumber(
          locale,
          payAtPickup ? copy.payAtPickup : copy.held,
          orderNumber,
        )}
      </Paragraph>
      <Facts
        items={[
          {
            label: formatMessage(locale, labels.items, { count: items.length }),
            value: items.map(
              (item) => `${item.title ?? labels.untitled} × ${item.quantity}`,
            ),
          },
          ...lines.map((line) => ({ label: line.label, value: line.amount })),
          { label: labels.total, value: total },
          { label: labels.delivery, value: delivery },
          ...(payAtPickup ?? []).map((way) => ({
            label: formatMessage(locale, labels.payBy, { method: way.label }),
            value: way.text,
          })),
        ]}
      />
      {orderUrl ? (
        <ActionButton href={orderUrl}>{copy.button}</ActionButton>
      ) : null}
      <Paragraph style={{ margin: 0 }}>
        {copy.after}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Sends the message a customer gets the moment their hold is confirmed:
 * the items, each line they will be charged, the total, and how the order
 * will reach them, in their language, its amounts written for it, in the
 * messaging plugin's layout. Given the database transaction that recorded
 * the order, the email waits on the mail queue for its commit.
 */
export const sendOrderConfirmationEmail = async ({
  currency,
  customerEmail,
  customerLocale,
  customerName,
  fulfillment,
  items,
  lines,
  locationName,
  orderNumber,
  orderUrl,
  payAtPickup = false,
  payload,
  req,
  total,
}: {
  currency: string
  customerEmail: string
  customerLocale?: null | string
  customerName: string
  /**
   * How the order reaches the customer, which the mail words with
   * `locationName`.
   */
  fulfillment: Pick<Order, 'fulfillmentMethod' | 'shippingAddress'>
  items: ShippedItem[]
  /**
   * The order's lines; the mail lists the subtotal and every non-zero
   * adjustment.
   */
  lines: OrderLines
  /** Where a pickup is collected, or null. */
  locationName: null | string
  orderNumber: string
  /**
   * A guest's order page, opened by its key; an account's orders are on the
   * account.
   */
  orderUrl?: string
  /** Paid when collected, not by a hold on a card. */
  payAtPickup?: boolean
  payload: Payload
  req?: PayloadRequest
  total: number
}): Promise<void> => {
  const locale = isSiteLocale(payload, customerLocale)
    ? customerLocale
    : getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const strings = getStoreEmailMessages(locale, context.messages)
  const formatting = getFormattingLocale(locale, getSiteCountry(payload))
  const money = (amount: number) => formatAmount(amount, currency, formatting)
  const ways = payAtPickup
    ? (await getPaymentInstructions(payload, locale, undefined, 'orders')).map(
        (row) => ({
          // The payment plugin's name for the method, in the customer's
          // language.
          label: row.label,
          text: row.instructions,
        }),
      )
    : null

  const { html, text } = await renderEmail(
    <Confirmation
      context={context}
      customerName={customerName}
      delivery={formatDelivery(fulfillment, locationName, {
        locale,
        street: true,
        words: strings.delivery,
      })}
      items={items}
      lines={buildMailLines(lines, locale, {
        formatting,
        words: strings.lines,
      }).map((line) => ({
        label: line.label,
        amount: money(line.amount),
      }))}
      orderNumber={orderNumber}
      orderUrl={orderUrl}
      payAtPickup={ways}
      strings={strings}
      total={money(total)}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: formatMessage(locale, strings.confirmation.subject, {
        number: orderNumber,
      }),
      text,
      to: customerEmail,
    },
    { req },
  )
}
