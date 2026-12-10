import type { Payload, PayloadRequest } from 'payload'

import {
  emailKit,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  formattingLocale,
  readerZoneOf,
  siteCountryOf,
} from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import type { CancelledMoney } from '../api/orders'
import { ORDERS_PATH } from '../lib/routes'

/** What happened to the order, in the customer's words. */
export type OrderUpdate =
  | { kind: 'cancelled'; money: CancelledMoney }
  | { kind: 'charged' }
  | { kind: 'collected' }
  | { kind: 'declined'; payAgainBy: Date }
  | { kind: 'lapsed' }
  | { kind: 'paid' }
  | { kind: 'refunded' }

/** A deadline: a time, on the customer's clock, its zone named. */
const momentLabel = (date: Date, locale: string, timeZone: string) =>
  formatDateTime(date.toISOString(), locale, timeZone)

const wording = (
  update: OrderUpdate,
  orderNumber: string,
  total: string,
  locale: string,
  timeZone: string,
): { body: string[]; heading: string; subject: string; action?: string } => {
  switch (update.kind) {
    case 'charged':
      return {
        subject: `Order ${orderNumber}: your card has been charged`,
        heading: 'Your card has been charged',
        body: [
          `The hold placed when you ordered has now been charged: ${total} for order ${orderNumber}.`,
          'Your order is still being prepared, and we will write when it is on its way or ready to collect.',
        ],
      }
    case 'collected':
      return {
        subject: `Order ${orderNumber} collected`,
        heading: 'Your order has been collected',
        body: [
          `Order ${orderNumber} has been handed over. We hope it was worth the trip.`,
        ],
      }
    case 'cancelled':
      return {
        subject: `Order ${orderNumber} cancelled`,
        heading: 'Your order has been cancelled',
        body: [
          update.money === 'none'
            ? `Order ${orderNumber} is cancelled. It was to be paid when collected, so nothing was charged.`
            : update.money === 'released'
              ? `Order ${orderNumber} is cancelled. Your card was never charged: the hold of ${total} has been released, and it disappears from your statement within a few days.`
              : `Order ${orderNumber} is cancelled and ${total} has been refunded to the card you paid with. It reaches your statement within five to ten days.`,
        ],
      }
    case 'refunded':
      return {
        subject: `Order ${orderNumber} refunded`,
        heading: 'Your order has been refunded',
        body: [
          `${total} for order ${orderNumber} has been refunded to the card you paid with. It reaches your statement within five to ten days.`,
        ],
      }
    case 'lapsed':
      return {
        subject: `Order ${orderNumber} has lapsed`,
        heading: 'Your order has lapsed',
        body: [
          `Order ${orderNumber} was not paid again after your card declined, so it has been cancelled and nothing has been charged. You are welcome to order again at any time.`,
        ],
      }
    case 'paid':
      return {
        subject: `Order ${orderNumber} is paid`,
        heading: 'Thank you — your order is paid',
        body: [
          `${total} for order ${orderNumber} has been paid. Your order is being prepared, and we will write when it is on its way or ready to collect.`,
        ],
      }
    case 'declined':
      return {
        subject: `Order ${orderNumber}: your card was declined`,
        heading: 'Your card was declined',
        body: [
          `When we went to charge order ${orderNumber}, your card declined the ${total}. Nothing has been taken.`,
          `You can pay again with another card, from the button below, until ${momentLabel(update.payAgainBy, locale, timeZone)}; after that the order lapses and the items go back on the shelf.`,
        ],
        action: 'Pay again',
      }
  }
}

const Update = ({
  action,
  body,
  context,
  customerName,
  heading,
  ordersUrl,
}: {
  action?: string
  body: string[]
  context: EmailContext
  customerName: string
  heading: string
  ordersUrl: string
}) => {
  const { ActionButton, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={heading}>
      <Heading>{heading}</Heading>
      <Paragraph>Dear {customerName},</Paragraph>
      {body.map((line) => (
        <Paragraph key={line}>{line}</Paragraph>
      ))}
      {action ? <ActionButton href={ordersUrl}>{action}</ActionButton> : null}
      <Paragraph style={{ margin: 0 }}>{context.site.name}</Paragraph>
    </Layout>
  )
}

/**
 * The customer hears at each turn of their order after the confirmation:
 * charged on the sixth day, collected, cancelled with the hold released
 * or the money refunded, refunded by staff, or declined with the deadline
 * to pay again. In their language, on the email kit.
 */
export const sendOrderUpdateEmail = async ({
  currency,
  customerEmail,
  customerLocale,
  customerName,
  customerTimeZone,
  orderNumber,
  orderUrl,
  payload,
  req,
  total,
  update,
}: {
  currency: string
  customerEmail: string
  customerLocale?: null | string
  customerName: string
  /** The customer's account zone, which a day in the mail is read on; else the site's. */
  customerTimeZone?: null | string
  orderNumber: string
  /**
   * A guest's order page, opened by its key; an account's orders are on the
   * account.
   */
  orderUrl?: string
  payload: Payload
  /**
   * The request whose database transaction the email is queued in; the email
   * waits for its commit.
   */
  req?: PayloadRequest
  total: number
  update: OrderUpdate
}): Promise<void> => {
  const locale = isSiteLocale(payload, customerLocale)
    ? customerLocale
    : defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)
  // The message is written in English: its amounts and days too, in the
  // site's country.
  const english = formattingLocale('en', siteCountryOf(payload))
  const words = wording(
    update,
    orderNumber,
    formatAmount(total, currency, english),
    english,
    readerZoneOf(payload, { timezone: customerTimeZone }),
  )
  const { html, text } = await renderEmail(
    <Update
      action={words.action}
      body={words.body}
      context={context}
      customerName={customerName}
      heading={words.heading}
      ordersUrl={
        orderUrl ?? `${payload.config.serverURL}/${locale}${ORDERS_PATH}`
      }
    />,
  )
  await deliverEmail(
    payload,
    { html, subject: words.subject, text, to: customerEmail },
    { req },
  )
}
