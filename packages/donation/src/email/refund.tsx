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
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formattingLocale,
  readerZoneOf,
  siteCountryOf,
} from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import { giftZoneOf } from '../lib/gift-zone'
import { standingAmountOf } from '../lib/standing-amount'
import type { Donation } from '../types'

const DonationRefunded = ({
  accountUrl,
  amountLabel,
  context,
  datedAtLabel,
  donorName,
  part,
}: {
  /** Where the donor's account lists their gifts; none for a guest's. */
  accountUrl?: string
  amountLabel: string
  context: EmailContext
  datedAtLabel: string
  donorName: string
  /** For a partial refund: the refunded and remaining amounts, formatted. */
  part?: { refundedLabel: string; standingLabel: string }
}) => {
  const { Heading, Layout, Link, Paragraph } = emailKit(context)
  return (
    <Layout
      preview={
        part
          ? `${part.refundedLabel} of your donation of ${amountLabel} was refunded`
          : `Your donation of ${amountLabel} was refunded`
      }
    >
      <Heading>
        {part
          ? 'Part of your donation was refunded'
          : 'Your donation was refunded'}
      </Heading>
      <Paragraph>Dear {donorName},</Paragraph>
      {part ? (
        <Paragraph>
          <strong>{part.refundedLabel}</strong> of your donation of{' '}
          {amountLabel} on {datedAtLabel} has been refunded, to the card or
          account it came from. The receipt we sent you for it now stands at{' '}
          <strong>{part.standingLabel}</strong>, and that is what your annual
          letter counts.
        </Paragraph>
      ) : (
        <Paragraph>
          Your donation of <strong>{amountLabel}</strong> on {datedAtLabel} has
          been refunded in full, to the card or account it came from. The
          receipt we sent you for it no longer stands, and the donation is not
          part of your annual letter.
        </Paragraph>
      )}
      <Paragraph>
        {accountUrl ? (
          <>
            Your donations are listed any time in{' '}
            <Link href={accountUrl}>your account</Link>.{' '}
          </>
        ) : null}
        If you did not expect this refund, reply to this email.
      </Paragraph>
      <Paragraph style={{ margin: 0 }}>
        With thanks,
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells a donor that a donation they were sent a receipt for was refunded:
 * in full, and the receipt no longer stands, or in part, and what it stands
 * at now. In the donor's language, signed by the site, as the receipt was.
 */
export const sendDonationRefundEmail = async ({
  donation,
  donorEmail,
  donorMailLocale,
  donorName,
  donorTimeZone,
  payload,
}: {
  donation: Pick<
    Donation,
    | 'amount'
    | 'currency'
    | 'donatedAt'
    | 'donor'
    | 'refundedAmount'
    | 'timeZone'
  >
  donorEmail: string
  donorMailLocale?: string | null
  donorName: string
  /** The donor's zone as `readerZoneOf` reads it, a gift's date's where it names none; else the site's. */
  donorTimeZone?: null | string
  payload: Payload
}): Promise<void> => {
  // The body is written in English: its dates and amounts too, in the
  // site's country.
  const formatAs = formattingLocale('en', siteCountryOf(payload))
  const amountLabel = formatAmount(donation.amount, donation.currency, formatAs)
  const standing = standingAmountOf(donation)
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
  // The gift's day where it was given.
  const datedAtLabel = new Intl.DateTimeFormat(formatAs, {
    dateStyle: 'long',
    timeZone: giftZoneOf(
      donation,
      readerZoneOf(payload, { timezone: donorTimeZone }),
    ),
  }).format(new Date(donation.donatedAt))
  const locale = isSiteLocale(payload, donorMailLocale)
    ? donorMailLocale
    : defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)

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
    />,
  )

  await deliverEmail(payload, {
    html,
    subject: part
      ? `Part of your donation to ${context.site.name} was refunded`
      : `Your donation to ${context.site.name} was refunded`,
    text,
    to: donorEmail,
  })
}
