import type Stripe from 'stripe'

import type { PayloadRequest } from 'payload'

import type {
  RefundableRecord,
  RefundRegistration,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { formattingLocale, idOf, siteCountryOf } from '@pravahaone/shared'
import { lockRow, withTransaction } from '@pravahaone/shared/payload'

import { sendDonationPaymentFailedNotice } from '../email/payment-failed'
import { sendDonationRefundEmail } from '../email/refund'
import { standingAmountOf } from '../lib/standing-amount'
import { donationOptions } from '../options'
import { recipientOf } from '../server/recipient'
import { DONATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import { getStripeClient } from './client'

const byReference = async (
  req: PayloadRequest,
  reference: string,
): Promise<Donation[]> => {
  const { docs } = await req.payload.find({
    collection: DONATIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: { processorReference: { equals: reference } },
  })
  return docs as Donation[]
}

/**
 * The invoice a recurring donation's month was paid by: a month is kept by
 * its invoice, and a refund names the payment. Nothing for a payment that
 * paid no invoice. A read that fails throws, and Stripe delivers the event
 * again: answering nothing would drop a month's refund or dispute unseen.
 */
const invoiceOf = async (
  stripe: Stripe,
  paymentIntent: string,
): Promise<null | string> => {
  const payments = await stripe.invoicePayments.list({
    limit: 1,
    payment: { payment_intent: paymentIntent, type: 'payment_intent' },
  })
  return idOf(payments.data[0]?.invoice) ?? null
}

/** What of a donation went back: its own count, else all of one marked refunded with none entered. */
const refundedOf = (donation: Donation): number =>
  donation.refundedAmount ??
  (donation.status === 'refunded' ? donation.amount : 0)

/** A donation as the refund's record, its amounts in `locale`. */
const recordOf =
  (locale: string) =>
  (donation: Donation): RefundableRecord => {
    const refunded = refundedOf(donation)
    const amount = formatAmount(donation.amount, donation.currency, locale)
    const stands = formatAmount(
      standingAmountOf({ amount: donation.amount, refundedAmount: refunded }),
      donation.currency,
      locale,
    )
    return {
      amount: donation.amount,
      collection: DONATIONS_SLUG,
      doc: String(donation.id),
      label: `Donation of ${amount}${refunded ? `, of which ${stands} stands` : ''}${donation.givenWith ? `, given with ${donation.givenWith}` : ''}`,
    }
  }

const read = async (req: PayloadRequest, id: string) =>
  (await req.payload.findByID({
    collection: DONATIONS_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    req,
  })) as Donation

/**
 * Writes what a refund or a dispute leaves of a donation. The row is taken
 * before it is read, so two deliveries of one event arriving together
 * write once, and whoever is told is told once, after the write is saved.
 * The status is worked out from the row every time, never switched:
 * disputed while the payer's bank holds the money, else refunded once all
 * of it went back, else completed. A donation that never completed is left
 * as it is. Answers the row as it was, or nothing where nothing changed.
 */
const settle = async (
  req: PayloadRequest,
  id: string,
  to: { disputed?: boolean; refunded?: number },
): Promise<Donation | null> =>
  withTransaction(req, async () => {
    await lockRow(req, { collection: DONATIONS_SLUG, id })
    const found = await read(req, id)
    if (found.status === 'failed') return null
    const was = refundedOf(found)
    const refundedAmount = Math.min(found.amount, to.refunded ?? was)
    const disputed = to.disputed ?? found.status === 'disputed'
    const status = disputed
      ? 'disputed'
      : refundedAmount >= found.amount
        ? 'refunded'
        : 'completed'
    if (status === found.status && refundedAmount === was) return null
    await req.payload.update({
      collection: DONATIONS_SLUG,
      data: { refundedAmount, status },
      depth: 0,
      id: found.id,
      overrideAccess: true,
      req,
    })
    return found
  })

/**
 * Tells a donor who was sent a receipt what a refund left of it, in the
 * refund's own write, so the messaging plugin queues the email with it.
 */
const tellDonor = async (
  req: PayloadRequest,
  before: Donation | null,
  refunded: number,
): Promise<void> => {
  if (!before?.receiptSent || refunded <= refundedOf(before)) return
  try {
    await sendDonationRefundEmail({
      donation: { ...before, refundedAmount: refunded },
      ...(await recipientOf(req, before)),
      payload: req.payload,
      req,
    })
  } catch (error) {
    req.payload.logger.error({
      donationId: String(before.id),
      err: error,
      msg: 'donation refund: the refund is recorded on the donation, and the mail to its donor failed',
    })
  }
}

/**
 * How donations meet refunds and disputes. A donation keeps the
 * payment it came from as its reference: a one-time gift's and a gift
 * beside a booking's are the payment intent, a month of a recurring gift's
 * is its invoice. What went back of a donation is recorded on it beside
 * what was charged: a part lowers what its receipt and the year's letter
 * count, the whole marks it refunded and takes it off both, and a donor
 * who was sent a receipt is told either way. What went back is Stripe's
 * count when the event is handled, so a refund that failed counts no
 * more. A dispute marks the donation disputed while the payer's bank
 * holds the money, which takes it off letters as a refund does. Whom the
 * site's `notify.failedPayments` names are mailed when it opens and when
 * it settles, and the donor never is: the address on the gift may not be
 * the cardholder's, so writing there is a person's decision. A gift
 * beside a booking is marked as one paid alone is, by a dispute of its
 * payment and by the whole of it refunded; a part refunded of that
 * payment is raised for a person, who enters what went back of the gift.
 */
export const donationRefunds: RefundRegistration = {
  find: async ({ paymentId, processor, req }) => {
    const direct = await byReference(req, paymentId)
    const record = recordOf(formattingLocale('en', siteCountryOf(req.payload)))
    if (direct.length > 0 || processor !== 'stripe') return direct.map(record)
    const invoice = await invoiceOf(getStripeClient(req.payload), paymentId)
    return invoice ? (await byReference(req, invoice)).map(record) : []
  },
  markDisputed: async ({ record, req }) => {
    await settle(req, record.doc, { disputed: true })
  },
  markPartRefunded: async ({ record, refunded, req }) =>
    withTransaction(req, async () => {
      const before = await settle(req, record.doc, { refunded })
      await tellDonor(req, before, Math.min(refunded, record.amount))
    }),
  markRefunded: async ({ record, req }) =>
    withTransaction(req, async () => {
      // All of it: the write keeps it to what the row holds as charged.
      const before = await settle(req, record.doc, { refunded: Infinity })
      await tellDonor(req, before, before?.amount ?? 0)
    }),
  owner: 'donation',
  tellOfDispute: async ({ dispute, inbox, record, req, step }) => {
    const due = step === 'created' && dispute.dueBy
    // In a write of its own, as a failed payment's: a notice that fails is
    // logged, and Stripe is answered all the same.
    await withTransaction(req, async () => {
      const donation = await read(req, record.doc)
      const locale = formattingLocale('en', siteCountryOf(req.payload))
      const told = await donationOptions(req.payload).notify.failedPayments({
        payload: req.payload,
        req,
      })
      await sendDonationPaymentFailedNotice({
        amountLabel: formatAmount(donation.amount, donation.currency, locale),
        currency: donation.currency,
        dispute: {
          amountLabel: formatAmount(dispute.amount, dispute.currency, locale),
          dueAt: due || null,
          givenAt: donation.donatedAt,
          givenWith: donation.givenWith,
          inboxId: inbox,
          reason: dispute.reason.replaceAll('_', ' '),
          receiptSent: Boolean(donation.receiptSent),
          step,
        },
        donor: { email: donation.email, name: donation.name },
        payload: req.payload,
        recipients: [...new Set(told.filter(Boolean))],
        reference: dispute.id,
        req,
      })
    }).catch((error: unknown) => {
      req.payload.logger.error({
        donationId: record.doc,
        err: error,
        msg: 'donation dispute: the notice to staff of a dispute was not sent.',
        reference: dispute.id,
      })
    })
  },
  unmarkDisputed: async ({ record, req }) => {
    await settle(req, record.doc, { disputed: false })
  },
}
