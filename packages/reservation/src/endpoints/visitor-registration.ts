import { APIError, isolateObjectProperty } from 'payload'
import type { Endpoint } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { BY_BOOKING_LINK } from '../hooks/enforce-cancellation-window'
import { computeTicketCode, verifyTicketLinkKey } from '../server/ticket-code'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/**
 * `POST /api/registrations/:id/cancel?key=`: a visitor cancels their registration
 * from its ticket, opened by the key its mails carry (`?k=` on the
 * ticket's link), which still opens it once an account has claimed it: the
 * key proves the mail was received. Held to the window a member is
 * (`BY_BOOKING_LINK`), as a stay cancelled by its link is; the guest and
 * staff are told as for any cancellation. Anything else is not found, which
 * tells nothing. Answers the registration's id and status.
 */
export const cancelVisitorRegistrationEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/cancel',
  handler: async (req) => {
    const id = req.routeParams?.id
    if (typeof id !== 'string' || !id) {
      // server-string: a request no page sends
      throw new APIError('Which registration?', 400)
    }
    const registration = (await req.payload.findByID({
      collection: REGISTRATIONS_SLUG,
      depth: 0,
      disableErrors: true,
      id,
      overrideAccess: true,
      req,
    })) as null | Registration
    const key = req.query?.key
    if (
      !registration ||
      typeof key !== 'string' ||
      !verifyTicketLinkKey(
        req.payload.secret,
        computeTicketCode(req.payload.secret, registration.id),
        key,
      )
    ) {
      throw refuse(
        404,
        'reservation.refusals.bookingNotFound',
        'Booking not found.',
      )
    }
    const cancelled = (await req.payload.update({
      collection: REGISTRATIONS_SLUG,
      context: { [BY_BOOKING_LINK]: true },
      data: { status: 'cancelled' },
      depth: 0,
      id: registration.id,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })) as Registration
    // answer: the registration's id and status, nothing of its guest
    return Response.json({ id: cancelled.id, status: cancelled.status })
  },
}
