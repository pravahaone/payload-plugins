import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  createEmailKit,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import {
  INCOMING_PAYMENTS_SLUG,
  type PaymentDispute,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'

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
  inbox,
}: {
  actionLabel?: string
  actionUrl: string
  body: string[]
  context: EmailContext
  heading: string
  /**
   * The payments inbox entry for the same money, for whoever reconciles
   * payments.
   */
  inbox?: string
}) => {
  const { ActionButton, Heading, Layout, Link, Paragraph } =
    createEmailKit(context)
  return (
    <Layout preview={heading}>
      <Heading>{heading}</Heading>
      {body.map((line) => (
        <Paragraph key={line}>{line}</Paragraph>
      ))}
      {inbox ? (
        <Paragraph>
          It has <Link href={inbox}>a line in the payments inbox</Link>, for
          whoever reconciles payments: set it aside once dealt with, saying what
          was done.
        </Paragraph>
      ) : null}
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
 * notice is written in English, as the admin panel is; only the email's
 * header and footer follow the app's default locale. The notices exist so
 * that no order paid by a hold waits unnoticed. Given the database
 * transaction the order was changed in, each email waits on the mail queue
 * for its commit.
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
  req,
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
  req?: PayloadRequest
  total: number
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      msg: 'store: no admins or coordinators to tell about the order',
      orderId: String(orderId),
    })
    return
  }
  const locale = getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  // The notice is written in English: its amounts and days too.
  const english = getFormattingLocale('en', getSiteCountry(payload))
  const words = wording(
    notice,
    orderNumber,
    formatAmount(total, currency, english),
    delivery,
    // Staff read days in the app's time zone.
    getReaderTimezone(payload, null),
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
  // One after another: queued emails share the transaction's one database
  // connection.
  for (const to of recipients) {
    await deliverEmail(
      payload,
      { html, subject: words.subject, text, to },
      { req },
    )
  }
}

/**
 * Tells staff that a card payment does not match the payment the store
 * opened (`getSettlementMismatch`): no order was recorded, the card may
 * still hold the money, and the payment's record in the admin panel is
 * where to start. Sent once, by whichever caller found it first. Given the
 * database transaction that marked the payment failed, each email waits on
 * the mail queue for its commit.
 */
export const sendStaffPaymentMismatchEmail = async ({
  alreadyOrdered = false,
  expected,
  payload,
  paymentIntentId,
  received,
  recipients,
  req,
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
  req?: PayloadRequest
  transactionId: number | string
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      msg: 'store: no admins or coordinators to tell about the payment',
      transactionId: String(transactionId),
    })
    return
  }
  const locale = getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const heading = 'A card payment did not match its order'
  const subject = `A card payment did not match: no order recorded (${paymentIntentId})`
  const formatAs = getFormattingLocale('en', getSiteCountry(payload))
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
  for (const to of recipients) {
    await deliverEmail(payload, { html, subject, text, to }, { req })
  }
}

/** What a dispute's notice says at each step: what became of the money. */
const DISPUTE_STEPS = {
  created: {
    money:
      "Stripe has taken the money back, and holds it until the dispute is settled. A response, where the bank allows one, is given in Stripe's Dashboard",
    subject: 'the payment is disputed',
    title: 'A payment is disputed',
  },
  lost: {
    money: "The money stays with the customer's bank.",
    subject: 'the dispute was lost',
    title: 'A dispute was lost',
  },
  won: {
    money: 'The money is back with the organization.',
    subject: 'the dispute was won',
    title: 'A dispute was won',
  },
}

/**
 * Tells staff that the bank behind the card that paid for an order
 * disputed the payment, or that the dispute settled: how much of what was
 * paid, why, when a response is due, and that the app changed nothing on
 * the order. Nothing on the order stops it being shipped or collected
 * while the dispute is open, so whether to is the staff's decision; the
 * customer is not written to, since a dispute can mean a card was used
 * without its owner's knowledge. Written in English, as the other staff
 * notices are. Given the database transaction the dispute was raised in,
 * the email waits on the mail queue for its commit; a failure to reach one
 * address is logged and the others still get theirs.
 */
export const sendStaffDisputeEmail = async ({
  currency,
  delivery,
  dispute,
  inbox,
  orderId,
  orderNumber,
  payload,
  recipients,
  req,
  step,
  total,
}: {
  currency: string
  /** "Ship to Eastfield, GB" or "Collect at Side Hall". */
  delivery: string
  dispute: PaymentDispute
  /**
   * The entry the payment plugin raised for the dispute in the payments
   * inbox.
   */
  inbox: number | string
  orderId: number | string
  orderNumber: string
  payload: Payload
  recipients: string[]
  req?: PayloadRequest
  step: 'created' | 'lost' | 'won'
  total: number
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      msg: 'store: no admins or coordinators to tell about the dispute',
      orderId: String(orderId),
    })
    return
  }
  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
  // The notice is written in English: its amounts and days too.
  const english = getFormattingLocale('en', getSiteCountry(payload))
  const told = DISPUTE_STEPS[step]
  const disputed = formatAmount(dispute.amount, dispute.currency, english)
  const paid = formatAmount(total, currency, english)
  const reason = dispute.reason.replaceAll('_', ' ')
  // Staff read days in the app's time zone.
  const due =
    step === 'created' && dispute.dueBy
      ? ` by ${momentLabel(new Date(dispute.dueBy), getReaderTimezone(payload, null), english)}`
      : ''
  const body =
    step === 'created'
      ? [
          `The bank behind the card that paid for order ${orderNumber} disputed ${disputed} of the ${paid} paid (${reason}). ${delivery}.`,
          `${told.money}${due}.`,
          'The site has not changed the order, and does not stop it being shipped or collected while the dispute is open: whether to is your decision.',
          "The site has not written to the customer about the dispute: whether to write is your decision. A dispute can mean a card was used without its owner's knowledge.",
        ]
      : [
          `The dispute of ${disputed} of the ${paid} paid for order ${orderNumber} (${reason}) was ${step}. ${delivery}.`,
          told.money,
          'The site has not changed the order: what to do with it is your decision.',
        ]
  const { html, text } = await renderEmail(
    <Notice
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${ORDERS_SLUG}/${orderId}`,
        serverURL: payload.config.serverURL,
      })}
      body={body}
      context={context}
      heading={told.title}
      inbox={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${INCOMING_PAYMENTS_SLUG}/${inbox}`,
        serverURL: payload.config.serverURL,
      })}
    />,
  )
  const subject = `Order ${orderNumber}: ${told.subject}`
  for (const to of recipients) {
    try {
      await deliverEmail(payload, { html, subject, text, to }, { req })
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: 'store: failed to write to staff about a dispute',
        orderId: String(orderId),
        recipient: to,
      })
    }
  }
}
