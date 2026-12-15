import type Stripe from 'stripe'

import type { PayloadRequest } from 'payload'

import type {
  RefundableRecord,
  RefundRegistration,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { getStripeClient } from '@pravahaone/payload-payment/stripe'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import { lockRow, withTransaction } from '@pravahaone/shared/payload'

import { sendDonationPaymentFailedNotice } from '../email/payment-failed'
import { sendDonationRefundEmail } from '../email/refund'
import { getNetAmount } from '../lib/standing-amount'
import { getDonationOptions } from '../options'
import { getRecipient } from '../server/recipient'
import { DONATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'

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
 * Returns the id of the invoice a payment paid, which is the reference of a
 * recurring donation's charge; `null` for a payment that paid no invoice. A
 * failed read throws, so Stripe delivers the event again rather than a
 * month's refund or dispute being dropped.
 */
const retrieveInvoiceId = async (
  stripe: Stripe,
  paymentIntent: string,
): Promise<null | string> => {
  const payments = await stripe.invoicePayments.list({
    limit: 1,
    payment: { payment_intent: paymentIntent, type: 'payment_intent' },
  })
  return getId(payments.data[0]?.invoice) ?? null
}

/**
 * Returns what of a donation was refunded: its `refundedAmount`, else the
 * whole amount for one marked refunded with none entered.
 */
const getRefundedAmount = (donation: Donation): number =>
  donation.refundedAmount ??
  (donation.status === 'refunded' ? donation.amount : 0)

/** Returns a donation as a refundable record, its amounts in `locale`. */
const buildRefundableRecord =
  (locale: string) =>
  (donation: Donation): RefundableRecord => {
    const refunded = getRefundedAmount(donation)
    const amount = formatAmount(donation.amount, donation.currency, locale)
    const stands = formatAmount(
      getNetAmount({ amount: donation.amount, refundedAmount: refunded }),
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

const getDonationById = async (req: PayloadRequest, id: string) =>
  (await req.payload.findByID({
    collection: DONATIONS_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    req,
  })) as Donation

/**
 * Writes what a refund or a dispute leaves of a donation, and returns the
 * donation as it was, or `null` where nothing changed. A failed donation is
 * left as it is.
 *
 * The donation is locked before it is read, so two deliveries of one event
 * write once, and whoever is told is told once, after the write is saved. The
 * status is worked out each time: disputed while the payer's bank holds the
 * money, else refunded once all of it went back, else completed.
 */
const settle = async (
  req: PayloadRequest,
  id: string,
  to: { disputed?: boolean; refunded?: number },
): Promise<Donation | null> =>
  withTransaction(req, async () => {
    await lockRow(req, { collection: DONATIONS_SLUG, id })
    const found = await getDonationById(req, id)
    if (found.status === 'failed') return null
    const was = getRefundedAmount(found)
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
  if (!before?.receiptSent || refunded <= getRefundedAmount(before)) return
  try {
    await sendDonationRefundEmail({
      donation: { ...before, refundedAmount: refunded },
      ...(await getRecipient(req, before)),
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
 * The plugin's refund and dispute handlers, registered with the payment
 * plugin. A donation's reference is the payment it came from: the payment
 * intent, or the invoice of a recurring donation's charge.
 *
 * A refund is recorded beside what was charged, as Stripe counts it when the
 * event is handled: a part lowers what the receipt and the annual letter
 * count, the whole marks the donation refunded, and a donor who was sent a
 * receipt is told either way.
 *
 * A dispute marks the donation disputed while the payer's bank holds the
 * money. `notify.failedPayments` is emailed when it opens and when it closes,
 * never the donor, whose address may not be the cardholder's. A part refunded
 * of a payment shared with a booking is raised for staff, who enter it.
 */
export const donationRefunds: RefundRegistration = {
  find: async ({ paymentId, processor, req }) => {
    const direct = await byReference(req, paymentId)
    const record = buildRefundableRecord(
      getFormattingLocale('en', getSiteCountry(req.payload)),
    )
    if (direct.length > 0 || processor !== 'stripe') return direct.map(record)
    const invoice = await retrieveInvoiceId(
      getStripeClient(req.payload),
      paymentId,
    )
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
      // All of it: `settle` caps it at the donation's amount.
      const before = await settle(req, record.doc, { refunded: Infinity })
      await tellDonor(req, before, before?.amount ?? 0)
    }),
  owner: 'donation',
  tellOfDispute: async ({ dispute, inbox, record, req, step }) => {
    const due = step === 'created' && dispute.dueBy
    // In a write of its own, as a failed payment's: a notice that fails is
    // logged, and Stripe is answered all the same.
    await withTransaction(req, async () => {
      const donation = await getDonationById(req, record.doc)
      const locale = getFormattingLocale('en', getSiteCountry(req.payload))
      const told = await getDonationOptions(req.payload).notify.failedPayments({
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
