import type { Payload } from 'payload'
import { formatAdminURL } from 'payload/shared'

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
import { defaultLocaleOf } from '@pravahaone/shared/payload'

import type { CancelledMoney } from '../api/orders'
import { ORDERS_SLUG, TRANSACTIONS_SLUG } from '../slugs'

/** Why staff are being written to about an order. */
export type StaffNotice =
  | { kind: 'cancelled'; money: CancelledMoney }
  | { kind: 'captured' }
  | { kind: 'declined'; payAgainBy: Date }
  | { kind: 'lapsed' }
  | { kind: 'paid' }
  | { kind: 'placed'; captureBy: Date }
  | { kind: 'placedUnpaid' }
  | { kind: 'reminder'; captureBy: Date; day: number }

/** Returns a moment the job acts at as a time in `timeZone`, the zone named. */
const momentLabel = (date: Date, timeZone: string, locale: string) =>
  formatDateTime(date.toISOString(), locale, timeZone)

const wording = (
  notice: StaffNotice,
  orderNumber: string,
  total: string,
  delivery: string,
  timeZone: string,
  /** The notice's language, English, in the app's country. */
  locale: string,
): { body: string[]; heading: string; subject: string } => {
  switch (notice.kind) {
    case 'placed':
      return {
        subject: `New order ${orderNumber}: ${total}, ${delivery}`,
        heading: 'A new order to fulfill',
        body: [
          `Order ${orderNumber} for ${total} is paid for by a hold on the customer's card. ${delivery}.`,
          `Marking it shipped or collected charges the card. If nobody has by ${momentLabel(notice.captureBy, timeZone, locale)}, the job charges it then and the order still waits to be fulfilled.`,
        ],
      }
    case 'placedUnpaid':
      return {
        subject: `New order ${orderNumber}: ${total} to pay at pickup, ${delivery}`,
        heading: 'A new order, to be paid when collected',
        body: [
          `Order ${orderNumber} for ${total} is not paid: the customer chose to pay when they collect it. ${delivery}.`,
          'Record the payment on the order (method, amount, and a check’s number) before marking it collected; the order cannot be marked collected unpaid. A payment sent ahead can be allocated to it from the payments inbox.',
        ],
      }
    case 'reminder':
      return {
        subject: `Order ${orderNumber} is still pending (day ${notice.day})`,
        heading: 'An order is still waiting',
        body: [
          `Order ${orderNumber} for ${total} was placed ${notice.day} days ago and has not been shipped or collected. ${delivery}.`,
          `The hold on the card is charged at ${momentLabel(notice.captureBy, timeZone, locale)} whether or not it has shipped by then.`,
        ],
      }
    case 'captured':
      return {
        subject: `Order ${orderNumber} charged by the job, still to fulfill`,
        heading: 'The card has been charged; the order is still pending',
        body: [
          `Nobody reached order ${orderNumber} within six days, so the hold of ${total} has been charged to keep it from expiring. ${delivery}.`,
          'The customer has been told their card was charged and their order is still being prepared. It needs to ship or be collected.',
        ],
      }
    case 'declined':
      return {
        subject: `Order ${orderNumber}: the card declined`,
        heading: 'A hold declined at capture',
        body: [
          `The card behind order ${orderNumber} (${total}) declined when it was charged. The order is unpaid and must not ship.`,
          `The customer has been asked to pay again by ${momentLabel(notice.payAgainBy, timeZone, locale)}; the order lapses on its own after that.`,
        ],
      }
    case 'lapsed':
      return {
        subject: `Order ${orderNumber} lapsed unpaid`,
        heading: 'An order lapsed',
        body: [
          `Order ${orderNumber} (${total}) was not paid again after its card declined, and has been cancelled. Nothing to do; the items were never shipped.`,
        ],
      }
    case 'paid':
      return {
        subject: `Order ${orderNumber} paid again, ready to fulfill`,
        heading: 'The customer paid again',
        body: [
          `Order ${orderNumber} (${total}) has been paid with another card after its hold declined. It can ship or be collected. ${delivery}.`,
        ],
      }
    case 'cancelled':
      return {
        subject: `Order ${orderNumber} cancelled by the customer`,
        heading: 'The customer cancelled an order',
        body: [
          `Order ${orderNumber} (${total}) was cancelled by the customer before it shipped. ${
            notice.money === 'none'
              ? 'It was to be paid at pickup and nothing had been paid.'
              : notice.money === 'released'
                ? 'The hold on their card has been released; nothing was charged.'
                : 'The charge has been refunded.'
          } Nothing to do unless it was already packed.`,
        ],
      }
  }
}

const Notice = ({
  actionLabel = 'Open the order',
  actionUrl,
  body,
  context,
  heading,
}: {
  actionLabel?: string
  actionUrl: string
  body: string[]
  context: EmailContext
  heading: string
}) => {
  const { ActionButton, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={heading}>
      <Heading>{heading}</Heading>
      {body.map((line) => (
        <Paragraph key={line}>{line}</Paragraph>
      ))}
      <ActionButton href={actionUrl}>{actionLabel}</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Sends staff a notice about an order, to each address in `recipients`
 * (the app's `notify.orders`), linking to the order in the admin. The
 * notice is written in English, as the admin panel is; only the mail's
 * header and footer follow the app's default locale. The notices exist so
 * that no order paid by a hold waits unnoticed.
 */
export const sendStaffOrderEmail = async ({
  currency,
  delivery,
  note,
  notice,
  orderId,
  orderNumber,
  payload,
  recipients,
  total,
}: {
  currency: string
  /** "Ship to Eastfield, GB" or "Collect at Side Hall", for the subject. */
  delivery: string
  /** The buyer's note to the store, told with a new order. */
  note?: null | string
  notice: StaffNotice
  orderId: number | string
  orderNumber: string
  payload: Payload
  recipients: string[]
  total: number
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      msg: 'store: no admins or coordinators to tell about the order',
      orderId: String(orderId),
    })
    return
  }
  const locale = defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)
  // The notice is written in English: its amounts and days too.
  const english = formattingLocale('en', siteCountryOf(payload))
  const words = wording(
    notice,
    orderNumber,
    formatAmount(total, currency, english),
    delivery,
    // Staff read days in the app's time zone.
    readerZoneOf(payload, null),
    english,
  )
  const { html, text } = await renderEmail(
    <Notice
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${ORDERS_SLUG}/${orderId}`,
        serverURL: payload.config.serverURL,
      })}
      body={
        note ? [...words.body, `The customer wrote: “${note}”`] : words.body
      }
      context={context}
      heading={words.heading}
    />,
  )
  await Promise.all(
    recipients.map((to) =>
      deliverEmail(payload, { html, subject: words.subject, text, to }),
    ),
  )
}

/**
 * What staff hear when a card payment does not match the payment the store
 * opened (`settlementMismatch`): no order was recorded, the card may still
 * hold the money, and the payment's record in the admin is where to start.
 * Sent once, by whichever caller found it first.
 */
export const sendStaffPaymentMismatchEmail = async ({
  alreadyOrdered = false,
  expected,
  payload,
  paymentIntentId,
  received,
  recipients,
  transactionId,
}: {
  /**
   * Whether the amounts agree and the cart was already ordered through
   * another payment.
   */
  alreadyOrdered?: boolean
  expected: { amount: number; currency: string }
  payload: Payload
  paymentIntentId: string
  received: { amount: number; currency: string }
  recipients: string[]
  transactionId: number | string
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      msg: 'store: no admins or coordinators to tell about the payment',
      transactionId: String(transactionId),
    })
    return
  }
  const locale = defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)
  const heading = 'A card payment did not match its order'
  const subject = `A card payment did not match: no order recorded (${paymentIntentId})`
  const formatAs = formattingLocale('en', siteCountryOf(payload))
  const reported = `Stripe reports ${formatAmount(received.amount, received.currency, formatAs)} on payment ${paymentIntentId}`
  const body = [
    `${
      alreadyOrdered
        ? `${reported}, for a cart that another payment already made an order of.`
        : `${reported}, where the store opened it for ${formatAmount(expected.amount, expected.currency, formatAs)}.`
    } No order was recorded, and the customer was told it could not be placed.`,
    'The card may still hold the money. Look at the payment in Stripe: release the hold or refund it, and get in touch with the customer.',
  ]
  const { html, text } = await renderEmail(
    <Notice
      actionLabel="Open the payment"
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${TRANSACTIONS_SLUG}/${transactionId}`,
        serverURL: payload.config.serverURL,
      })}
      body={body}
      context={context}
      heading={heading}
    />,
  )
  await Promise.all(
    recipients.map((to) => deliverEmail(payload, { html, subject, text, to })),
  )
}
