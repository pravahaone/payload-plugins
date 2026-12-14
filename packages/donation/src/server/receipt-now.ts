import type { PayloadRequest } from 'payload'

import { sendDonationReceiptEmail } from '../email/receipt'
import { DONATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import { recipientOf } from './recipient'

/**
 * A gift whose money is proven and whose donor asked for it (a card the
 * processor took, a Zelle or check the donor reported and the bank showed)
 * is receipted at once, to the address on its row. A mail that fails is
 * logged and leaves the receipt for a person to send. Inside the caller's
 * transaction the receipt is queued with it, so a write rolled back sends
 * none. The gift is marked `receiptSent` only once the receipt is sent: by
 * the mail job when it was queued, so a receipt the provider never takes
 * is never marked.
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
      ...(await recipientOf(req, donation)),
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
