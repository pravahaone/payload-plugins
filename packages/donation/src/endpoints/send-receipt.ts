import { APIError, type Endpoint } from 'payload'

import { canManageDonations } from '../access/predicates'
import { sendDonationReceiptEmail } from '../email/receipt'
import { getRecipient } from '../server/recipient'
import type { Donation } from '../types'

// server-strings: staff — a receipt is sent from the admin panel, by whoever keeps the ledger

/**
 * The `POST /api/donations/:id/send-receipt` endpoint, which emails a
 * completed donation's receipt, for whoever may manage donations. A donation
 * the webhook records is receipted at once; one staff enter is not, so that
 * entering past years emails nobody, and staff send each receipt here. Sending
 * again is allowed, for a copy or after a bounce.
 */
export const sendReceiptEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/send-receipt',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    if (!canManageDonations(req)) {
      throw new APIError(
        'Only whoever keeps the ledger of donations may send a receipt.',
        403,
      )
    }

    if (!id) throw new APIError('Missing donation id.', 400)

    // Read as the plugin's type: an app with no generated types gets the
    // fallback type rather than Payload's untyped document.
    const donation = (await payload.findByID({
      collection: 'donations',
      id: String(id),
      depth: 1,
      disableErrors: true,
      overrideAccess: true,
      req,
    })) as Donation | null
    if (!donation) throw new APIError('Donation not found.', 404)

    // As for the receipt's download: a donation that was refunded, is
    // disputed or never completed has no receipt to send.
    if (donation.status !== 'completed') {
      throw new APIError('This donation was not completed.', 422)
    }

    try {
      await sendDonationReceiptEmail({
        donation,
        ...(await getRecipient(req, donation)),
        payload,
      })
    } catch (error) {
      payload.logger.error({
        err: error,
        donationId: String(id),
        msg: 'send-receipt: failed to send the donation receipt email',
      })
      throw new APIError(
        'Failed to send the receipt email. See the server log.',
        502,
      )
    }

    await payload.update({
      collection: 'donations',
      id: String(id),
      data: { receiptSent: true },
      depth: 0,
      overrideAccess: true,
      req,
    })

    return Response.json({ ok: true })
  },
}
