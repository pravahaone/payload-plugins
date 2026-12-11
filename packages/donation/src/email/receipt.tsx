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
import {
  formattingLocale,
  readerZoneOf,
  siteCountryOf,
} from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import {
  otherReceipterName,
  receiptingEntityOf,
} from '../collections/donation-receipt'
import { giftZoneOf } from '../lib/gift-zone'
import { isOrganizationsOwn } from '../lib/receipt'
import { standingAmountOf } from '../lib/standing-amount'
import { acknowledgmentOf, readTaxStatement } from '../server/places'
import { LOCATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'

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
}: {
  /** Where the donor's account shows the gift; none for a guest's. */
  accountUrl?: string
  amountLabel: string
  context: EmailContext
  /** Of the amount, what the donor added to cover the processor's fee. */
  coveredFeeLabel?: string
  datedAtLabel: string
  donorName: string
  /**
   * What the gift came with, when it was given beside another payment's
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
}) => {
  const { Facts, Heading, Layout, Link, Paragraph } = emailKit(context)
  return (
    <Layout preview={`Thank you for your donation of ${amountLabel}`}>
      <Heading>Thank you for your donation</Heading>
      <Paragraph>Dear {donorName},</Paragraph>
      <Paragraph>
        Thank you for your generous donation of <strong>{amountLabel}</strong>{' '}
        on {datedAtLabel}. Your support makes our work possible.
      </Paragraph>
      <Facts
        items={[
          { label: 'Amount', value: amountLabel },
          ...(coveredFeeLabel
            ? [
                {
                  label: 'Including',
                  value: `${coveredFeeLabel} toward processing fees`,
                },
              ]
            : []),
          { label: 'Date', value: datedAtLabel },
          ...(givenWith
            ? [
                {
                  label: 'Given with',
                  value: givenWithValueLabel
                    ? `${givenWith} (estimated value ${givenWithValueLabel}; its price is not part of this donation)`
                    : `${givenWith} (its price is not part of this donation)`,
                },
              ]
            : []),
          ...(locationName ? [{ label: 'For', value: locationName }] : []),
          ...(receivedBy ? [{ label: 'Received by', value: receivedBy }] : []),
          ...(receiptedElsewhereBy
            ? [{ label: 'Tax receipt from', value: receiptedElsewhereBy }]
            : []),
        ]}
      />
      {taxStatement ? <Paragraph>{taxStatement}</Paragraph> : null}
      {acknowledgment ? <Paragraph>{acknowledgment}</Paragraph> : null}
      {receiptedElsewhereBy ? (
        <Paragraph>
          This donation reached us through {receiptedElsewhereBy}, which gives
          you the tax receipt for it; it is not part of our annual letter.
          {accountUrl ? (
            <>
              {' '}
              A record of it is available any time from{' '}
              <Link href={accountUrl}>your account</Link>.
            </>
          ) : null}
        </Paragraph>
      ) : accountUrl ? (
        <Paragraph>
          A record of this donation is available any time from{' '}
          <Link href={accountUrl}>your account</Link>. An annual tax
          substantiation letter aggregating every donation in a calendar year is
          generated separately.
        </Paragraph>
      ) : (
        <Paragraph>
          Keep this email as your record of this donation. To change or stop a
          monthly gift, reply to it.
        </Paragraph>
      )}
      <Paragraph style={{ margin: 0 }}>
        With gratitude,
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * The thank-you for one donation, signed by the site: written in English with
 * dates and amounts in the site's country; the site's name and the account
 * link follow the donor's language.
 * Sent when staff choose to, and at once for a gift whose money is proven
 * and whose donor asked for it (`sendReceiptNow`); never for a donation
 * staff enter, so a backfilled historical donation mails no one.
 */
export const sendDonationReceiptEmail = async ({
  donation,
  donorEmail,
  donorMailLocale,
  donorName,
  donorTimeZone,
  payload,
  req,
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
    | 'timeZone'
  >
  donorEmail: string
  donorMailLocale?: string | null
  donorName: string
  /** The donor's zone as `readerZoneOf` reads it, a gift's date's where it names none; else the site's. */
  donorTimeZone?: null | string
  payload: Payload
  /** The write the receipt tells of: inside its transaction the receipt waits for its commit. */
  req?: PayloadRequest
}): Promise<void> => {
  // The body is written in English, so its tax line, its dates and its
  // amounts are too, the last two in the site's country.
  const written = 'en'
  const formatAs = formattingLocale(written, siteCountryOf(payload))
  // What stands of it: a receipt sent again after a part was refunded.
  const amountLabel = formatAmount(
    standingAmountOf(donation),
    donation.currency,
    formatAs,
  )
  const coveredFeeLabel = donation.coveredFee
    ? formatAmount(donation.coveredFee, donation.currency, formatAs)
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

  // The donation's location, and the legal entity that location belongs to: whose name and tax ID the donor's records should show.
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
  const ours = isOrganizationsOwn(donation)
  const entity = ours
    ? await receiptingEntityOf(payload, donation, { locale })
    : null
  const taxStatement = (await readTaxStatement(entity, written)) ?? undefined
  const acknowledgment = acknowledgmentOf(entity) ?? undefined
  const receivedBy = entity
    ? [entity.legalName, entity.taxId ? `Tax ID ${entity.taxId}` : null]
        .filter(Boolean)
        .join(', ')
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
      receiptedElsewhereBy={ours ? undefined : otherReceipterName(donation)}
      receivedBy={receivedBy}
      taxStatement={taxStatement}
    />,
  )

  await deliverEmail(
    payload,
    {
      html,
      subject: `Thank you for your donation to ${context.site.name}`,
      text,
      to: donorEmail,
    },
    { req },
  )
}
