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
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { getDonationTimezone } from '../lib/donation-zone'
import { getNetAmount } from '../lib/standing-amount'
import type { Donation } from '../types'
import {
  getDonationEmailMessages,
  formatRichMessage,
  type DonationEmailMessages,
} from './messages'

const DonationRefunded = ({
  accountUrl,
  amountLabel,
  context,
  datedAtLabel,
  donorName,
  part,
  words,
}: {
  /** Where the donor's account lists their donations; none for a guest's. */
  accountUrl?: string
  amountLabel: string
  context: EmailContext
  datedAtLabel: string
  donorName: string
  /** For a partial refund: the refunded and remaining amounts, formatted. */
  part?: { refundedLabel: string; standingLabel: string }
  words: DonationEmailMessages
}) => {
  const { Heading, Layout, Link, Paragraph } = createEmailKit(context)
  const locale = context.site.locale
  const copy = part ? words.refund.part : words.refund.full
  const values = {
    amount: amountLabel,
    date: datedAtLabel,
    refunded: part?.refundedLabel ?? '',
    standing: part?.standingLabel ?? '',
  }
  return (
    <Layout preview={formatMessage(locale, copy.preview, values)}>
      <Heading>{copy.heading}</Heading>
      <Paragraph>
        {formatMessage(locale, words.greeting, { name: donorName })}
      </Paragraph>
      <Paragraph>
        {formatRichMessage(
          locale,
          copy.body,
          { date: datedAtLabel },
          part
            ? {
                amount: amountLabel,
                refunded: <strong>{part.refundedLabel}</strong>,
                standing: <strong>{part.standingLabel}</strong>,
              }
            : { amount: <strong>{amountLabel}</strong> },
        )}
      </Paragraph>
      <Paragraph>
        {accountUrl ? (
          <>
            {formatRichMessage(
              locale,
              words.refund.account,
              {},
              {
                link: <Link href={accountUrl}>{words.refund.accountLink}</Link>,
              },
            )}{' '}
          </>
        ) : null}
        {words.refund.unexpected}
      </Paragraph>
      <Paragraph style={{ margin: 0 }}>
        {words.signOff}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells a donor that a donation they were sent a receipt for was refunded:
 * in full, and the receipt no longer stands, or in part, and what it stands
 * at now. In the donor's language, its amounts and date too, signed with
 * the app's name.
 */
export const sendDonationRefundEmail = async ({
  donation,
  donorEmail,
  donorMailLocale,
  donorName,
  donorTimezone,
  payload,
  req,
}: {
  donation: Pick<
    Donation,
    | 'amount'
    | 'currency'
    | 'donatedAt'
    | 'donor'
    | 'refundedAmount'
    | 'timezone'
  >
  donorEmail: string
  donorMailLocale?: string | null
  donorName: string
  /**
   * The donor's time zone, for a donation that names none; without it, the
   * app's.
   */
  donorTimezone?: null | string
  payload: Payload
  /**
   * The request of the write the refund is recorded in: inside its
   * transaction, the email is queued with it.
   */
  req?: PayloadRequest
}): Promise<void> => {
  const locale = isSiteLocale(payload, donorMailLocale)
    ? donorMailLocale
    : getDefaultLocale(payload)
  const formatAs = getFormattingLocale(locale, getSiteCountry(payload))
  const amountLabel = formatAmount(donation.amount, donation.currency, formatAs)
  const standing = getNetAmount(donation)
  const part = standing
    ? {
        refundedLabel: formatAmount(
          donation.amount - standing,
          donation.currency,
          formatAs,
        ),
        standingLabel: formatAmount(standing, donation.currency, formatAs),
      }
    : undefined
  // The donation's day where it was made.
  const datedAtLabel = new Intl.DateTimeFormat(formatAs, {
    dateStyle: 'long',
    timeZone: getDonationTimezone(
      donation,
      getReaderTimezone(payload, { timezone: donorTimezone }),
    ),
  }).format(new Date(donation.donatedAt))
  const context = await buildSiteEmailContext(payload, locale)
  const words = getDonationEmailMessages(locale, context.messages)

  const { html, text } = await renderEmail(
    <DonationRefunded
      accountUrl={
        donation.donor
          ? `${payload.config.serverURL}/${locale}/account`
          : undefined
      }
      amountLabel={amountLabel}
      context={context}
      datedAtLabel={datedAtLabel}
      donorName={donorName}
      part={part}
      words={words}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: formatMessage(
        locale,
        (part ? words.refund.part : words.refund.full).subject,
        { site: context.site.name },
      ),
      text,
      to: donorEmail,
    },
    { req },
  )
}
