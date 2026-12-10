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
import { formattingLocale, siteCountryOf } from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

/** One line of the order as the mail lists it. */
export type ShippedItem = { title: string; quantity: number }

const Shipped = ({
  context,
  customerName,
  items,
  orderNumber,
  total,
  trackingReference,
}: {
  context: EmailContext
  customerName: string
  items: ShippedItem[]
  orderNumber: string
  total: string
  trackingReference?: null | string
}) => {
  const { Facts, Heading, Layout, Paragraph } = emailKit(context)
  return (
    <Layout preview={`Your order ${orderNumber} is on its way`}>
      <Heading>Your order is on its way</Heading>
      <Paragraph>Dear {customerName},</Paragraph>
      <Paragraph>
        We have posted your order <strong>{orderNumber}</strong>. Here is what
        is in the parcel.
      </Paragraph>
      <Facts
        items={[
          {
            label: items.length > 1 ? 'Items' : 'Item',
            value: items.map((item) => `${item.title} × ${item.quantity}`),
          },
          { label: 'Total', value: total },
          ...(trackingReference
            ? [{ label: 'Tracking', value: trackingReference }]
            : []),
        ]}
      />
      <Paragraph style={{ margin: 0 }}>
        Thank you for your order.
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * The message a customer gets when staff mark their order shipped: what
 * was posted, the total, and the carrier's reference when there is one,
 * in their language, on the email kit.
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
  /** The write the message tells of: inside its transaction the message waits for its commit. */
  req?: PayloadRequest
  total: number
  trackingReference?: null | string
}): Promise<void> => {
  const locale = isSiteLocale(payload, customerLocale)
    ? customerLocale
    : defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)

  const { html, text } = await renderEmail(
    <Shipped
      context={context}
      customerName={customerName}
      items={items}
      orderNumber={orderNumber}
      // English, as the message is, in the site's country.
      total={formatAmount(
        total,
        currency,
        formattingLocale('en', siteCountryOf(payload)),
      )}
      trackingReference={trackingReference}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: `Your order ${orderNumber} is on its way`,
      text,
      to: customerEmail,
    },
    { req },
  )
}
