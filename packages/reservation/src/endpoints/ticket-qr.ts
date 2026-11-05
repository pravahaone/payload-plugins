import QRCode from 'qrcode'

import { APIError, type Endpoint } from 'payload'

import { scanPath } from '../lib/routes'
import { resolveTicketCode } from '../server/ticket-code'

/**
 * `GET /api/registrations/ticket/:code/qr`: the ticket's QR as a PNG, for the
 * messages that carry it and for anything that prints it. Public, since a
 * mail client fetches it with no session; it gives away nothing but the
 * URL already in the code, and answers only for a code this server
 * issued. The code carries no locale (`scanPath`): the page opens in the
 * language of the phone that scans it.
 */
export const ticketQrEndpoint: Endpoint = {
  method: 'get',
  path: '/ticket/:code/qr',
  handler: async (req) => {
    const code = (req.routeParams?.code as string | undefined) ?? ''
    const registration = await resolveTicketCode(req.payload, code)
    // server-string: the ticket page shows its own text when the image fails
    if (!registration) throw new APIError('Not a ticket this site issued.', 404)
    const png = await QRCode.toBuffer(
      `${req.payload.config.serverURL}${scanPath(code)}`,
      {
        errorCorrectionLevel: 'M',
        margin: 2,
        type: 'png',
        width: 480,
      },
    )
    return new Response(new Uint8Array(png), {
      headers: {
        'Cache-Control': 'private, max-age=86400',
        'Content-Type': 'image/png',
      },
    })
  },
}
