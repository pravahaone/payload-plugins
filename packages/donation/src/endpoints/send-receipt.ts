import type { Endpoint } from 'payload'

import { manageDonations } from '../access/predicates'
import { sendDonationReceiptEmail } from '../email/receipt'
import { recipientOf } from '../server/recipient'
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

    if (!manageDonations(req)) {
      return Response.json(
        {
          error:
            'Only whoever keeps the ledger of donations may send a receipt.',
        },
        { status: 403 },
      )
    }

    if (!id) {
      return Response.json({ error: 'Missing donation id.' }, { status: 400 })
    }

    let donation: Donation

    try {
      // Read as the module's type: a site with no generated types gets the
      // fallback rather than Payload's untyped document.
      donation = (await payload.findByID({
        collection: 'donations',
        id: String(id),
        depth: 1,
        overrideAccess: true,
        req,
      })) as Donation
    } catch {
      // findByID throws for a missing id rather than returning null, so
      // catching is how this answers 404.
      return Response.json({ error: 'Donation not found.' }, { status: 404 })
    }

    // As the receipt's download is: a gift that was refunded, is under
    // dispute or never completed has no receipt to send.
    if (donation.status !== 'completed') {
      return Response.json(
        { error: 'This donation was not completed.' },
        { status: 422 },
      )
    }

    try {
      await sendDonationReceiptEmail({
        donation,
        ...(await recipientOf(req, donation)),
        payload,
      })
    } catch (error) {
      payload.logger.error({
        err: error,
        donationId: String(id),
        msg: 'send-receipt: failed to send the donation receipt email',
      })

      return Response.json(
        { error: 'Failed to send the receipt email. See the server log.' },
        { status: 502 },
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
