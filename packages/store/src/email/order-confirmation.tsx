import type { Payload } from 'payload'

import {
  emailKit,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { paymentInstructionsFor } from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { formattingLocale, siteCountryOf } from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import type { ShippedItem } from './order-shipped'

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
  total: string
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={`Order ${orderNumber} confirmed`}>
      <Heading>Thank you for your order</Heading>
      <Paragraph>Dear {customerName},</Paragraph>
      {payAtPickup ? (
        <Paragraph>
          We have received your order <strong>{orderNumber}</strong>. Nothing
          has been charged: you pay the total when you collect it, or before if
          you prefer, and it is handed over once it is paid. Here is what you
          ordered.
        </Paragraph>
      ) : (
        <Paragraph>
          We have received your order <strong>{orderNumber}</strong>. Your card
          has been authorized for the total and is charged when the order ships
          or is collected, or after six days at the latest. Here is what you
          ordered.
        </Paragraph>
      )}
      <Facts
        items={[
          {
            label: items.length > 1 ? 'Items' : 'Item',
            value: items.map((item) => `${item.title} × ${item.quantity}`),
          },
          ...lines.map((line) => ({ label: line.label, value: line.amount })),
          { label: 'Total', value: total },
          { label: 'Delivery', value: delivery },
          ...(payAtPickup ?? []).map((way) => ({
            label: `Pay by ${way.label}`,
            value: way.text,
          })),
        ]}
      />
      {orderUrl ? (
        <ActionButton href={orderUrl}>See your order</ActionButton>
      ) : null}
      <Paragraph style={{ margin: 0 }}>
        We will write again when it is on its way or ready to collect.
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * The message a customer gets the moment their hold is confirmed: the
 * items, each line they will be charged, the total, and how the order
 * will reach them, in their language, on the email kit.
 */
export const sendOrderConfirmationEmail = async ({
  currency,
  customerEmail,
  customerLocale,
  customerName,
  delivery,
  items,
  lines,
  orderNumber,
  orderUrl,
  payAtPickup = false,
  payload,
  total,
}: {
  currency: string
  customerEmail: string
  customerLocale?: null | string
  customerName: string
  /** "Shipped to …" or "Collect at …", in words. */
  delivery: string
  items: ShippedItem[]
  /** Every non-zero line but the total: the subtotal, discounts, tax and shipping. */
  lines: { label: string; amount: number }[]
  orderNumber: string
  /**
   * A guest's order page, opened by its key; an account's orders are on the
   * account.
   */
  orderUrl?: string
  /** Paid when collected, not by a hold on a card. */
  payAtPickup?: boolean
  payload: Payload
  total: number
}): Promise<void> => {
  const locale = isSiteLocale(payload, customerLocale)
    ? customerLocale
    : defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)
  // English, as the message is, in the site's country.
  const english = formattingLocale('en', siteCountryOf(payload))
  const money = (amount: number) => formatAmount(amount, currency, english)
  const ways = payAtPickup
    ? (await paymentInstructionsFor(payload, locale, undefined, 'orders')).map(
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
      delivery={delivery}
      items={items}
      lines={lines.map((line) => ({
        label: line.label,
        amount: money(line.amount),
      }))}
      orderNumber={orderNumber}
      orderUrl={orderUrl}
      payAtPickup={ways}
      total={money(total)}
    />,
  )

  await deliverEmail(payload, {
    html,
    subject: `Order ${orderNumber} confirmed`,
    text,
    to: customerEmail,
  })
}
