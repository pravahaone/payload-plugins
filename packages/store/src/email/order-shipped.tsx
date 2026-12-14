import type { ReactNode } from 'react'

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
import { formattingLocale, siteCountryOf } from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import { storeEmailMessages, type StoreEmailMessages } from './messages'

/** One line of the order as the mail lists it; the mail words a null title. */
export type ShippedItem = { title: null | string; quantity: number }

/**
 * Returns a sentence with the order's number in bold, the number standing
 * for `{number}` so the sentence reads whole in the text part.
 */
export const withNumber = (
  locale: string,
  template: string,
  orderNumber: string,
): ReactNode => {
  const [before, after] = formatMessage(locale, template, {
    number: '\u0000',
  }).split('\u0000')
  return (
    <>
      {before}
      <strong>{orderNumber}</strong>
      {after}
    </>
  )
}

const Shipped = ({
  context,
  customerName,
  items,
  orderNumber,
  strings,
  total,
  trackingReference,
}: {
  context: EmailContext
  customerName: string
  items: ShippedItem[]
  orderNumber: string
  strings: StoreEmailMessages
  total: string
  trackingReference?: null | string
}) => {
  const { Facts, Heading, Layout, Paragraph } = emailKit(context)
  const locale = context.site.locale
  const copy = strings.shipped
  const labels = strings.labels
  return (
    <Layout
      preview={formatMessage(locale, copy.subject, { number: orderNumber })}
    >
      <Heading>{copy.heading}</Heading>
      <Paragraph>
        {formatMessage(locale, strings.greeting, { name: customerName })}
      </Paragraph>
      <Paragraph>{withNumber(locale, copy.body, orderNumber)}</Paragraph>
      <Facts
        items={[
          {
            label: formatMessage(locale, labels.items, { count: items.length }),
            value: items.map(
              (item) => `${item.title ?? labels.untitled} × ${item.quantity}`,
            ),
          },
          { label: labels.total, value: total },
          ...(trackingReference
            ? [{ label: labels.tracking, value: trackingReference }]
            : []),
        ]}
      />
      <Paragraph style={{ margin: 0 }}>
        {copy.after}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Sends the message a customer gets when staff mark their order shipped:
 * what was posted, the total, and the carrier's reference when there is
 * one, in their language, its amount written for it, in the messaging
 * plugin's layout.
 */
export const sendOrderShippedEmail = async ({
  currency,
  customerEmail,
  customerLocale,
  customerName,
  items,
  orderNumber,
  payload,
  req,
  total,
  trackingReference,
}: {
  currency: string
  customerEmail: string
  customerLocale?: null | string
  customerName: string
  items: ShippedItem[]
  orderNumber: string
  payload: Payload
  /**
   * The request whose database transaction the email is queued in; the email
   * waits for its commit.
   */
  req?: PayloadRequest
  total: number
  trackingReference?: null | string
}): Promise<void> => {
  const locale = isSiteLocale(payload, customerLocale)
    ? customerLocale
    : defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)
  const strings = storeEmailMessages(locale, context.messages)

  const { html, text } = await renderEmail(
    <Shipped
      context={context}
      customerName={customerName}
      items={items}
      orderNumber={orderNumber}
      strings={strings}
      total={formatAmount(
        total,
        currency,
        formattingLocale(locale, siteCountryOf(payload)),
      )}
      trackingReference={trackingReference}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: formatMessage(locale, strings.shipped.subject, {
        number: orderNumber,
      }),
      text,
      to: customerEmail,
    },
    { req },
  )
}
