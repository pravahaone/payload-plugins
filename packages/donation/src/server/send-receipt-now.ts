import type { PayloadRequest } from 'payload'

import { sendDonationReceiptEmail } from '../email/receipt'
import { DONATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import { getRecipient } from './recipient'

/**
 * Sends a donation's receipt at once, for a donation whose money is proven
 * and whose donor asked for it: a card Stripe took, or a Zelle or check the
 * donor reported and the bank showed. A failed email is logged and leaves the
 * receipt for staff to send. Inside the caller's transaction the email is
 * queued with it, so a rolled-back write sends none; `receiptSent` is set
 * only once the email is sent.
 */
export const sendReceiptNow = async ({
  donation,
  req,
  source,
}: {
  donation: Donation
  req: PayloadRequest
  /** Who is sending, for the log: the Stripe webhook, the payments inbox. */
  source: string
}): Promise<void> => {
  const joined = Boolean(req.transactionID)
  try {
    await sendDonationReceiptEmail({
      donation,
      ...(await getRecipient(req, donation)),
      payload: req.payload,
      req,
      sentMark: {
        collection: DONATIONS_SLUG,
        field: 'receiptSent',
        id: donation.id,
      },
    })
  } catch (error) {
    // A failed write rolls back the transaction it joined (the payments
    // inbox's allocation), so the caller must fail with it.
    if (joined && !req.transactionID) throw error
    req.payload.logger.error({
      err: error,
      donationId: String(donation.id),
      msg: `${source}: failed to send the automatic receipt email`,
    })
  }
}
