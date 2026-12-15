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
  type SentMark,
} from '@pravahaone/payload-messaging/server'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import {
  getOtherReceipterName,
  getReceiptingEntity,
} from '../collections/donation-receipt'
import { getDonationTimezone } from '../lib/donation-zone'
import { isReceiptedByOrganization } from '../lib/receipt'
import { getNetAmount } from '../lib/standing-amount'
import { getAcknowledgment, getTaxStatement } from '../server/locations'
import { LOCATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import { formatRichMessage } from './messages'
import {
  getDonationReceiptMessages,
  type DonationReceiptMessages,
} from './receipt-messages'

const DonationReceipt = ({
  accountUrl,
  amountLabel,
  context,
  coveredFeeLabel,
  datedAtLabel,
  donorName,
  acknowledgment,
  givenWith,
  givenWithValueLabel,
  locationName,
  receiptedElsewhereBy,
  receivedBy,
  taxStatement,
  words,
}: {
  /** Where the donor's account shows the donation; none for a guest's. */
  accountUrl?: string
  amountLabel: string
  /** The email context, with `site.locale` the receipt's language. */
  context: EmailContext
  /** Of the amount, what the donor added to cover the processor's fee. */
  coveredFeeLabel?: string
  datedAtLabel: string
  donorName: string
  /**
   * What the donation came with, when it was made beside another payment's
   * price (a registration, a stay): that price is not part of it.
   */
  givenWith?: string
  /** What that is estimated to be worth, formatted, where it was said. */
  givenWithValueLabel?: string
  /** The location the donation is for. */
  locationName?: string
  /**
   * Whoever else gives the donor the tax receipt (a giving platform, a
   * donor-advised fund): the donation is thanked and not receipted here.
   */
  receiptedElsewhereBy?: string
  /** The legal entity that received it: its name, and its tax ID if on file. */
  receivedBy?: string
  /**
   * What that entity says of goods or services given in return, and of its
   * tax status: its own words or the plugin's; none where it says nothing.
   */
  acknowledgment?: string
  taxStatement?: string
  /** The receipt's words, all in the language of `context.site.locale`. */
  words: DonationReceiptMessages
}) => {
  const { Facts, Heading, Layout, Link, Paragraph } = createEmailKit(context)
  const { locale } = context.site
  const facts = words.facts
  const record = (message: string) =>
    formatRichMessage(
      locale,
      message,
      {},
      { link: <Link href={accountUrl!}>{words.recordLink}</Link> },
    )
  return (
    <Layout
      preview={formatMessage(locale, words.preview, { amount: amountLabel })}
    >
      <Heading>{words.heading}</Heading>
      <Paragraph>
        {formatMessage(locale, words.greeting, { name: donorName })}
      </Paragraph>
      <Paragraph>
        {formatRichMessage(
          locale,
          words.thanks,
          { date: datedAtLabel },
          { amount: <strong>{amountLabel}</strong> },
        )}
      </Paragraph>
      <Facts
        items={[
          { label: facts.amount, value: amountLabel },
          ...(coveredFeeLabel
            ? [
                {
                  label: facts.including,
                  value: formatMessage(locale, facts.coveredFee, {
                    fee: coveredFeeLabel,
                  }),
                },
              ]
            : []),
          { label: facts.date, value: datedAtLabel },
          ...(givenWith
            ? [
                {
                  label: facts.givenWith,
                  value: givenWithValueLabel
                    ? formatMessage(locale, facts.givenWithValue, {
                        givenWith,
                        value: givenWithValueLabel,
                      })
                    : formatMessage(locale, facts.givenWithPrice, {
                        givenWith,
                      }),
                },
              ]
            : []),
          ...(locationName ? [{ label: facts.for, value: locationName }] : []),
          ...(receivedBy
            ? [{ label: facts.receivedBy, value: receivedBy }]
            : []),
          ...(receiptedElsewhereBy
            ? [{ label: facts.taxReceiptFrom, value: receiptedElsewhereBy }]
            : []),
        ]}
      />
      {taxStatement ? <Paragraph>{taxStatement}</Paragraph> : null}
      {acknowledgment ? <Paragraph>{acknowledgment}</Paragraph> : null}
      {receiptedElsewhereBy ? (
        <Paragraph>
          {formatMessage(locale, words.elsewhere, {
            receiptedBy: receiptedElsewhereBy,
          })}
          {accountUrl ? <> {record(words.elsewhereRecord)}</> : null}
        </Paragraph>
      ) : accountUrl ? (
        <Paragraph>{record(words.record)}</Paragraph>
      ) : (
        <Paragraph>{words.keep}</Paragraph>
      )}
      <Paragraph style={{ margin: 0 }}>
        {words.signOff}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Sends a donation's receipt email, signed with the app's name. It is written
 * whole in the donor's language where the app gives a complete receipt in it,
 * else in English (`getDonationReceiptMessages`), dates and amounts included.
 * It is sent when staff choose to, and at once for a donation whose money is
 * proven and whose donor asked for it (`sendReceiptNow`).
 */
export const sendDonationReceiptEmail = async ({
  donation,
  donorEmail,
  donorMailLocale,
  donorName,
  donorTimezone,
  payload,
  req,
  sentMark,
}: {
  donation: Pick<
    Donation,
    | 'amount'
    | 'coveredFee'
    | 'currency'
    | 'donatedAt'
    | 'donor'
    | 'givenWith'
    | 'givenWithValue'
    | 'location'
    | 'receiptedBy'
    | 'receiptedByName'
    | 'receiptingEntity'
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
   * The request of the write the receipt tells of: inside its transaction,
   * the receipt waits for the commit.
   */
  req?: PayloadRequest
  /** The checkbox set once the receipt is sent, not when it is queued. */
  sentMark?: SentMark
}): Promise<void> => {
  const locale = isSiteLocale(payload, donorMailLocale)
    ? donorMailLocale
    : getDefaultLocale(payload)
  const site = await buildSiteEmailContext(payload, locale)
  // One language for every word, date and amount of it: the donor's where
  // the receipt is complete in it, else English.
  const { locale: written, words } = getDonationReceiptMessages(
    locale,
    site.messages,
  )
  const context = { ...site, site: { ...site.site, locale: written } }
  // The entity's own sentences in that language, where the app has it.
  const readIn = isSiteLocale(payload, written) ? written : locale
  const formatAs = getFormattingLocale(written, getSiteCountry(payload))
  // What stands of it: a receipt sent again after a part was refunded.
  const amountLabel = formatAmount(
    getNetAmount(donation),
    donation.currency,
    formatAs,
  )
  const coveredFeeLabel = donation.coveredFee
    ? formatAmount(donation.coveredFee, donation.currency, formatAs)
    : undefined
  // The donation's day where it was made.
  const datedAtLabel = new Intl.DateTimeFormat(formatAs, {
    dateStyle: 'long',
    timeZone: getDonationTimezone(
      donation,
      getReaderTimezone(payload, { timezone: donorTimezone }),
    ),
  }).format(new Date(donation.donatedAt))

  // The donation's location, whose legal entity's name and tax ID the
  // donor's records show.
  const locationId =
    donation.location && typeof donation.location === 'object'
      ? donation.location.id
      : donation.location
  const place = locationId
    ? await payload
        .findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          id: locationId,
          overrideAccess: true,
        })
        .catch(() => null)
    : null
  // Who receipts it: the legal entity entered on the donation, else its
  // location's; or somebody else.
  const ours = isReceiptedByOrganization(donation)
  const entity = ours
    ? await getReceiptingEntity(payload, donation, { locale: readIn })
    : null
  const taxStatement =
    getTaxStatement(entity, written, words.taxStatus) ?? undefined
  const acknowledgment =
    getAcknowledgment(entity, words.acknowledgment) ?? undefined
  const receivedBy = entity
    ? entity.taxId
      ? formatMessage(written, words.facts.receivedByTaxId, {
          legalName: entity.legalName,
          taxId: entity.taxId,
        })
      : entity.legalName
    : undefined

  const { html, text } = await renderEmail(
    <DonationReceipt
      accountUrl={
        donation.donor
          ? `${payload.config.serverURL}/${locale}/account`
          : undefined
      }
      acknowledgment={acknowledgment}
      amountLabel={amountLabel}
      context={context}
      coveredFeeLabel={coveredFeeLabel}
      datedAtLabel={datedAtLabel}
      donorName={donorName}
      givenWith={donation.givenWith ?? undefined}
      givenWithValueLabel={
        donation.givenWith && donation.givenWithValue
          ? formatAmount(donation.givenWithValue, donation.currency, formatAs)
          : undefined
      }
      locationName={place?.name ?? undefined}
      receiptedElsewhereBy={
        ours ? undefined : getOtherReceipterName(donation, words.receiptedBy)
      }
      receivedBy={receivedBy}
      taxStatement={taxStatement}
      words={words}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: formatMessage(written, words.subject, {
        site: context.site.name,
      }),
      text,
      to: donorEmail,
    },
    { req, sentMark },
  )
}
