import QRCode from 'qrcode'

import { APIError, type Endpoint } from 'payload'

import { buildScanPath } from '../lib/routes'
import { resolveTicketCode } from '../server/ticket-code'

/**
 * The `GET /api/registrations/ticket/:code/qr` endpoint: the ticket's QR code
 * as a PNG, for the emails that carry it and for printing. Public, since an
 * email client fetches it with no session; it reveals nothing but the URL
 * already in the code, and answers only for a code this server issued. The URL
 * has no locale (`buildScanPath`), so the page opens in the scanning phone's
 * language.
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
      `${req.payload.config.serverURL}${buildScanPath(code)}`,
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
