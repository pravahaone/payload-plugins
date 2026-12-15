import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  createEmailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
  type Fact,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { INCOMING_PAYMENTS_SLUG } from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { buildDonationPath } from '../lib/routes'
import { RECURRING_DONATIONS_SLUG } from '../slugs'
import {
  getDonationEmailMessages,
  formatRichMessage,
  type DonationEmailMessages,
} from './messages'

const DonationPaymentFailed = ({
  amountLabel,
  context,
  donorName,
  donateUrl,
  words,
}: {
  amountLabel: string
  context: EmailContext
  donorName: string
  donateUrl: string
  words: DonationEmailMessages
}) => {
  const { Heading, Layout, Link, Paragraph } = createEmailKit(context)
  const locale = context.site.locale
  const copy = words.paymentFailed
  return (
    <Layout
      preview={formatMessage(locale, copy.preview, { amount: amountLabel })}
    >
      <Heading>{copy.heading}</Heading>
      <Paragraph>
        {formatMessage(locale, words.greeting, { name: donorName })}
      </Paragraph>
      <Paragraph>
        {formatRichMessage(
          locale,
          copy.body,
          {},
          { amount: <strong>{amountLabel}</strong> },
        )}
      </Paragraph>
      <Paragraph>
        {formatRichMessage(
          locale,
          copy.again,
          {},
          { link: <Link href={donateUrl}>{copy.againLink}</Link> },
        )}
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
 * Tells a donor that the payment for a donation they were told was on its way
 * did not clear, and that nothing was recorded or receipted. In the donor's
 * language, its amount too, signed with the app's name.
 */
export const sendDonationPaymentFailedEmail = async ({
  amount,
  currency,
  donorEmail,
  donorMailLocale,
  donorName,
  payload,
  req,
}: {
  /** What the donation was for, in the currency's smallest unit. */
  amount: number
  currency: string
  donorEmail: string
  donorMailLocale?: string | null
  donorName: string
  payload: Payload
  /**
   * The request of the write the email tells of: inside its transaction, it is
   * sent on the commit.
   */
  req?: PayloadRequest
}): Promise<void> => {
  const locale = isSiteLocale(payload, donorMailLocale)
    ? donorMailLocale
    : getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const words = getDonationEmailMessages(locale, context.messages)

  const { html, text } = await renderEmail(
    <DonationPaymentFailed
      amountLabel={formatAmount(
        amount,
        currency,
        getFormattingLocale(locale, getSiteCountry(payload)),
      )}
      context={context}
      donorName={donorName}
      donateUrl={`${payload.config.serverURL}${buildDonationPath(locale, 'donate')}`}
      words={words}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: formatMessage(locale, words.paymentFailed.subject, {
        site: context.site.name,
      }),
      text,
      to: donorEmail,
    },
    { req },
  )
}

/** A one-time donation's failed payment, as the notice to staff tells it. */
type OneTimeFailure = {
  /** When the donor began the donation, at checkout. */
  begunAt: string
  /** Whether the donor was mailed that it did not go through. */
  donorTold: boolean
  /** The line raised for it in the payments inbox. */
  inboxId: number | string
}

/** A recurring donation's failed charge, as the notice to staff tells it. */
type RecurringFailure = {
  /** When the processor reported the failure. */
  failedAt: string
  /** The recurring donation the charge was for. */
  id: number | string
  /** When the processor will next try the charge, where it says. */
  nextAttemptAt: null | string
}

/** A dispute by the donor's bank, as the notice to staff tells it. */
type DonationDispute = {
  /** What of the payment the bank disputes. */
  amountLabel: string
  /** When Stripe wants the response by, where it gives a day. */
  dueAt: null | string
  /** When the donation was made. */
  givenAt: string
  /**
   * What its payment paid for beside it, such as a booking's name; none for a
   * donation paid alone.
   */
  givenWith?: null | string
  /** The line raised for it in the payments inbox. */
  inboxId: number | string
  /** Why, in Stripe's word for it. */
  reason: string
  /** Whether the donor had been sent a receipt for the donation. */
  receiptSent: boolean
  /** Opened, or settled either way. */
  step: 'created' | 'lost' | 'won'
}

/**
 * What a dispute's notice says at each step: what became of the money, and
 * what the plugin did to the donation.
 */
const DISPUTE_STEPS = {
  created: {
    marked:
      "The site marked the donation disputed: while the dispute is open it is off the donor's annual letter and the year's total, and its receipt neither downloads nor verifies.",
    money:
      "Stripe has taken the money back, and holds it until the dispute is settled. A response, where the bank allows one, is given in Stripe's Dashboard.",
    title: 'A donation is disputed',
  },
  lost: {
    marked:
      "The donation stays marked disputed on the site: off the donor's annual letter and the year's total, with a receipt that neither downloads nor verifies.",
    money: "The money stays with the donor's bank.",
    title: "A donation's dispute was lost",
  },
  won: {
    marked:
      'The donation is not marked disputed on the site: it stands as it did before the dispute, on the annual letter of the year it was donated and on its receipt.',
    money: 'The money is back with the organization.',
    title: "A donation's dispute was won",
  },
}

const Notice = ({
  actionUrl,
  amountLabel,
  context,
  dispute,
  facts,
  nextAttempt,
  oneTime,
}: {
  actionUrl: string
  amountLabel: string
  context: EmailContext
  dispute?: DonationDispute
  facts: Fact[]
  /** A recurring donation's: when its charge is next tried, where known. */
  nextAttempt?: string
  oneTime?: OneTimeFailure
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
  if (dispute) {
    const told = DISPUTE_STEPS[dispute.step]
    return (
      <Layout
        preview={`${told.title}: ${dispute.amountLabel} of ${amountLabel}`}
      >
        <Heading>{told.title}</Heading>
        <Paragraph>
          {dispute.step === 'created'
            ? "The donor's bank disputed"
            : 'The dispute of'}{' '}
          <strong>{dispute.amountLabel}</strong> of a donation of{' '}
          <strong>{amountLabel}</strong> through Stripe
          {dispute.step === 'created' ? '' : ` was ${dispute.step}`}.{' '}
          {told.money}
        </Paragraph>
        <Paragraph>{told.marked}</Paragraph>
        {dispute.givenWith ? (
          <Paragraph>
            The donation was given with {dispute.givenWith}, on the one payment.
            The site changed nothing there: what stands of it is your decision.
          </Paragraph>
        ) : null}
        <Facts items={facts} />
        <Paragraph>
          The site has not written to the donor about the dispute, and does not:
          whether to write is your decision. The address on the donation may not
          be the cardholder&apos;s, and a dispute can mean a card was used
          without its owner&apos;s knowledge.
        </Paragraph>
        <Paragraph>
          It has a line in the payments inbox. Set the line aside once dealt
          with, saying what was done.
        </Paragraph>
        <ActionButton href={actionUrl}>
          Open it in the payments inbox
        </ActionButton>
        <Paragraph muted style={{ margin: 0 }}>
          {context.site.name}
        </Paragraph>
      </Layout>
    )
  }
  if (!oneTime) {
    return (
      <Layout
        preview={`A recurring donation's charge of ${amountLabel} failed`}
      >
        <Heading>A recurring donation&apos;s charge failed</Heading>
        <Paragraph>
          The first attempt to charge <strong>{amountLabel}</strong> for a
          recurring donation through Stripe failed: the money did not arrive,
          and no donation was recorded and no receipt sent for it.{' '}
          {nextAttempt
            ? `Stripe is to try again on ${nextAttempt}.`
            : 'Stripe may try again, as its retry settings say.'}{' '}
          The site did not write to the donor: Stripe does, where its emails for
          failed payments are on.
        </Paragraph>
        <Facts items={facts} />
        <Paragraph>
          Later attempts at this charge are not written about. The recurring
          donation shows the status Stripe reports; a charge that goes through
          is recorded and receipted as any other.
        </Paragraph>
        <ActionButton href={actionUrl}>
          Open the recurring donation
        </ActionButton>
        <Paragraph muted style={{ margin: 0 }}>
          {context.site.name}
        </Paragraph>
      </Layout>
    )
  }
  return (
    <Layout preview={`A donation of ${amountLabel} failed to clear`}>
      <Heading>A donation failed to clear</Heading>
      <Paragraph>
        A bank debit for a donation of <strong>{amountLabel}</strong> through
        Stripe was returned: the money did not arrive, and no donation was
        recorded and no receipt sent.{' '}
        {oneTime.donorTold
          ? 'The donor was mailed that it did not go through.'
          : 'The session has no email the ledger takes, so the donor was not told.'}
      </Paragraph>
      <Facts items={facts} />
      <Paragraph>
        It has a line in the payments inbox. Set the line aside once dealt with,
        saying what was done.
      </Paragraph>
      <ActionButton href={actionUrl}>
        Open it in the payments inbox
      </ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells the staff that `notify.failedPayments` names that a payment did not
 * go through, or that the donor's bank disputed one, with what they need to
 * act and a link to its payments inbox line or to the recurring donation. The
 * notice is in English, dates and amounts included; only the app's name and
 * the messaging plugin's footer follow the app's default locale. A failure to
 * reach one address is logged and the others still get theirs.
 */
export const sendDonationPaymentFailedNotice = async ({
  amountLabel,
  currency,
  donor,
  payload,
  recipients,
  reference,
  req,
  ...failure
}: {
  amountLabel: string
  currency: string
  donor: { email?: null | string; name?: null | string }
  payload: Payload
  recipients: readonly string[]
  reference: string
  req?: PayloadRequest
} & (
  | { dispute: DonationDispute; oneTime?: undefined; recurring?: undefined }
  | { dispute?: undefined; oneTime: OneTimeFailure; recurring?: undefined }
  | { dispute?: undefined; oneTime?: undefined; recurring: RecurringFailure }
)): Promise<void> => {
  if (recipients.length === 0) return
  const { dispute, oneTime, recurring } = failure
  const context = await buildSiteEmailContext(
    payload,
    getDefaultLocale(payload),
  )
  // Staff read dates in the app's time zone.
  const dated = (iso: string) =>
    formatDateTime(
      iso,
      getFormattingLocale('en', getSiteCountry(payload)),
      getReaderTimezone(payload, null),
    )
  const nextAttempt = recurring?.nextAttemptAt
    ? dated(recurring.nextAttemptAt)
    : undefined
  const inboxId = (dispute ?? oneTime)?.inboxId
  const { html, text } = await renderEmail(
    <Notice
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: recurring
          ? `/collections/${RECURRING_DONATIONS_SLUG}/${recurring.id}`
          : `/collections/${INCOMING_PAYMENTS_SLUG}/${inboxId}`,
        serverURL: payload.config.serverURL,
      })}
      amountLabel={amountLabel}
      context={context}
      dispute={dispute}
      facts={[
        { label: 'Donor', value: donor.name || '-' },
        { label: 'Email', value: donor.email || '-' },
        {
          label: dispute ? 'Donation' : 'Amount',
          value: `${amountLabel} (${currency.toUpperCase()})`,
        },
        ...(dispute
          ? [
              { label: 'Donated', value: dated(dispute.givenAt) },
              {
                label: 'Disputed',
                value: `${dispute.amountLabel} (${dispute.reason})`,
              },
              ...(dispute.dueAt
                ? [{ label: 'Response due', value: dated(dispute.dueAt) }]
                : []),
              {
                label: 'Receipt sent',
                value: dispute.receiptSent ? 'Yes' : 'No',
              },
            ]
          : [
              oneTime
                ? { label: 'Begun', value: dated(oneTime.begunAt) }
                : { label: 'Failed', value: dated(recurring.failedAt) },
            ]),
        { label: 'Stripe reference', value: reference },
      ]}
      nextAttempt={nextAttempt}
      oneTime={oneTime}
    />,
  )
  const subject = dispute
    ? `${DISPUTE_STEPS[dispute.step].title}: ${dispute.amountLabel} of ${amountLabel} (${reference})`
    : oneTime
      ? `A donation of ${amountLabel} failed to clear (${reference})`
      : `A recurring donation's charge of ${amountLabel} failed (${reference})`
  for (const to of recipients) {
    try {
      await deliverEmail(payload, { html, subject, text, to }, { req })
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: dispute
          ? 'donation: failed to write to staff about a dispute'
          : 'donation: failed to write to staff about a payment that failed',
        recipient: to,
        reference,
      })
    }
  }
}
