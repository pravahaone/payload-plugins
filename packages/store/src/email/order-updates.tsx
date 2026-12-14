import type { Payload, PayloadRequest } from 'payload'

import {
  emailKit,
  formatMessage,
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
import { storeEmailMessages, type StoreEmailMessages } from './messages'

/** What happened to the order, in the customer's words. */
export type OrderUpdate =
  | { kind: 'cancelled'; money: CancelledMoney }
  | { kind: 'charged' }
  | { kind: 'collected' }
  | { kind: 'declined'; payAgainBy: Date }
  | { kind: 'lapsed' }
  | { kind: 'paid' }
  | { amount: number; kind: 'partRefunded' }
  | { kind: 'ready'; location: null | string }
  | { kind: 'refunded' }

/**
 * Returns the subject, heading, paragraphs and button of an update, in the
 * mail's strings, with the order's number, its amounts and the deadline
 * already written for the reader's language.
 */
const wording = (
  update: OrderUpdate,
  strings: StoreEmailMessages['updates'],
  locale: string,
  values: { deadline?: string; number: string; total: string },
  money: (amount: number) => string,
): { body: string[]; heading: string; subject: string; action?: string } => {
  const text = (template: string, extra: Record<string, string> = {}) =>
    formatMessage(locale, template, { ...values, ...extra })
  const copy = strings[update.kind]
  const paragraphs = (() => {
    switch (update.kind) {
      case 'ready':
        return [
          update.location
            ? text(strings.ready.at, { location: update.location })
            : text(strings.ready.here),
          ...strings.ready.body.map((line) => text(line)),
        ]
      case 'cancelled':
        return [text(strings.cancelled[update.money])]
      case 'partRefunded':
        return strings.partRefunded.body.map((line) =>
          text(line, { amount: money(update.amount) }),
        )
      default:
        return strings[update.kind].body.map((line) => text(line))
    }
  })()
  return {
    subject: text(copy.subject),
    heading: text(copy.heading),
    body: paragraphs,
    ...(update.kind === 'declined' ? { action: strings.declined.action } : {}),
  }
}

const Update = ({
  action,
  body,
  context,
  greeting,
  heading,
  ordersUrl,
}: {
  action?: string
  body: string[]
  context: EmailContext
  greeting: string
  heading: string
  ordersUrl: string
}) => {
  const { ActionButton, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={heading}>
      <Heading>{heading}</Heading>
      <Paragraph>{greeting}</Paragraph>
      {body.map((line) => (
        <Paragraph key={line}>{line}</Paragraph>
      ))}
      {action ? <ActionButton href={ordersUrl}>{action}</ActionButton> : null}
      <Paragraph style={{ margin: 0 }}>{context.site.name}</Paragraph>
    </Layout>
  )
}

/**
 * Sends the customer a change to their order after the confirmation:
 * charged on the sixth day, ready, collected, cancelled with the hold
 * released or the money refunded, refunded by staff in whole or in part,
 * paid, lapsed, or declined with the deadline to pay again. In their
 * language, its amounts and the deadline written for it, on the email kit.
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
  const strings = storeEmailMessages(locale, context.messages)
  const formatting = formattingLocale(locale, siteCountryOf(payload))
  const money = (amount: number) => formatAmount(amount, currency, formatting)
  const words = wording(
    update,
    strings.updates,
    locale,
    {
      number: orderNumber,
      total: money(total),
      ...(update.kind === 'declined'
        ? {
            // A deadline: a time, on the customer's clock, its zone named.
            deadline: formatDateTime(
              update.payAgainBy.toISOString(),
              formatting,
              readerZoneOf(payload, { timezone: customerTimeZone }),
            ),
          }
        : {}),
    },
    money,
  )
  const { html, text } = await renderEmail(
    <Update
      action={words.action}
      body={words.body}
      context={context}
      greeting={formatMessage(locale, strings.greeting, {
        name: customerName,
      })}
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
