import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  emailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
  type Fact,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { INCOMING_PAYMENTS_SLUG } from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  formattingLocale,
  readerZoneOf,
  siteCountryOf,
} from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import { donationPath } from '../lib/routes'
import { RECURRING_DONATIONS_SLUG } from '../slugs'
import {
  donationEmailMessages,
  richMessage,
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
  const { Heading, Layout, Link, Paragraph } = emailKit(context)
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
        {richMessage(
          locale,
          copy.body,
          {},
          { amount: <strong>{amountLabel}</strong> },
        )}
      </Paragraph>
      <Paragraph>
        {richMessage(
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
 * Tells a donor that the payment for a gift they were told was on its way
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
  /** What the gift was for, in the currency's smallest unit. */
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
    : defaultLocaleOf(payload)
  const context = await siteEmailContext(payload, locale)
  const words = donationEmailMessages(locale, context.messages)

  const { html, text } = await renderEmail(
    <DonationPaymentFailed
      amountLabel={formatAmount(
        amount,
        currency,
        formattingLocale(locale, siteCountryOf(payload)),
      )}
      context={context}
      donorName={donorName}
      donateUrl={`${payload.config.serverURL}${donationPath(locale, 'donate')}`}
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

/** A one-time gift's failed payment, as the notice to staff tells it. */
type OneTimeFailure = {
  /** When the donor began the gift, at checkout. */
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

/** A gift's dispute by the donor's bank, as the notice to staff tells it. */
type GiftDispute = {
  /** What of the payment the bank disputes. */
  amountLabel: string
  /** When Stripe wants the response by, where it gives a day. */
  dueAt: null | string
  /** When the gift was given. */
  givenAt: string
  /** What its payment paid for beside it, a booking's name; none for a gift paid alone. */
  givenWith?: null | string
  /** The line raised for it in the payments inbox. */
  inboxId: number | string
  /** Why, in Stripe's word for it. */
  reason: string
  /** Whether the donor had been sent a receipt for the gift. */
  receiptSent: boolean
  /** Opened, or settled either way. */
  step: 'created' | 'lost' | 'won'
}

/**
 * What a dispute's notice says at each step: what became of the money, and
 * what the site did to the gift.
 */
const DISPUTE_STEPS = {
  created: {
    marked:
      "The site marked the gift disputed: while the dispute is open it is off the donor's annual letter and the year's total, and its receipt neither downloads nor verifies.",
    money:
      "Stripe has taken the money back, and holds it until the dispute is settled. A response, where the bank allows one, is given in Stripe's Dashboard.",
    title: 'A gift is disputed',
  },
  lost: {
    marked:
      "The gift stays marked disputed on the site: off the donor's annual letter and the year's total, with a receipt that neither downloads nor verifies.",
    money: "The money stays with the donor's bank.",
    title: "A gift's dispute was lost",
  },
  won: {
    marked:
      'The gift is not marked disputed on the site: it stands as it did before the dispute, on the annual letter of the year it was given and on its receipt.',
    money: 'The money is back with the organization.',
    title: "A gift's dispute was won",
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
  dispute?: GiftDispute
  facts: Fact[]
  /** A recurring donation's: when its charge is next tried, where known. */
  nextAttempt?: string
  oneTime?: OneTimeFailure
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } = emailKit(context)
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
          <strong>{dispute.amountLabel}</strong> of a gift of{' '}
          <strong>{amountLabel}</strong> through Stripe
          {dispute.step === 'created' ? '' : ` was ${dispute.step}`}.{' '}
          {told.money}
        </Paragraph>
        <Paragraph>{told.marked}</Paragraph>
        {dispute.givenWith ? (
          <Paragraph>
            The gift was given with {dispute.givenWith}, on the one payment. The
            site changed nothing there: what stands of it is your decision.
          </Paragraph>
        ) : null}
        <Facts items={facts} />
        <Paragraph>
          The site has not written to the donor about the dispute, and does not:
          whether to write is your decision. The address on the gift may not be
          the cardholder&apos;s, and a dispute can mean a card was used without
          its owner&apos;s knowledge.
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
    <Layout preview={`A gift of ${amountLabel} failed to clear`}>
      <Heading>A gift failed to clear</Heading>
      <Paragraph>
        A bank debit for a gift of <strong>{amountLabel}</strong> through Stripe
        was returned: the money did not arrive, and no donation was recorded and
        no receipt sent.{' '}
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
 * Tells the staff the app's `notify.failedPayments` names that a payment
 * did not go through, or that the donor's bank disputed one. The notice is
 * in English, its dates and amounts too, whatever the app's locales; only
 * the site name and the footer the messaging plugin adds follow the app's
 * default locale. A one-time gift's: what a person needs to match it by
 * hand (who donated, how much, when it was begun, the processor's reference)
 * and a link to its line in the payments inbox. A
 * recurring donation's charge: whose, how much, when it failed and is next
 * tried, and a link to the recurring donation. A dispute, opened or
 * settled: whose gift, how much of it and why, when a response is due,
 * whether a receipt is out, what the site did to the gift, a link to its
 * line in the payments inbox, and that writing to the donor is theirs to
 * decide. A failure to reach one address is logged and the others still get
 * theirs.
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
  | { dispute: GiftDispute; oneTime?: undefined; recurring?: undefined }
  | { dispute?: undefined; oneTime: OneTimeFailure; recurring?: undefined }
  | { dispute?: undefined; oneTime?: undefined; recurring: RecurringFailure }
)): Promise<void> => {
  if (recipients.length === 0) return
  const { dispute, oneTime, recurring } = failure
  const context = await siteEmailContext(payload, defaultLocaleOf(payload))
  // Staff read the organization's days, on the site's clock.
  const dated = (iso: string) =>
    formatDateTime(
      iso,
      formattingLocale('en', siteCountryOf(payload)),
      readerZoneOf(payload, null),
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
          label: dispute ? 'Gift' : 'Amount',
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
      ? `A gift of ${amountLabel} failed to clear (${reference})`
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
