import { APIError, isolateObjectProperty } from 'payload'
import type { Endpoint } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { BY_BOOKING_LINK } from '../hooks/assert-within-self-service-window'
import { verifyRegistrationCancelKey } from '../server/ticket-code'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/**
 * The `POST /api/registrations/:id/cancel?key=` endpoint, where a visitor
 * cancels their registration from its ticket with the cancel key only the
 * guest's own emails carry (`?c=` on the ticket's link). The key proves the
 * email was received, so it works also after an account claimed the
 * registration; the view key, which a shared wallet pass carries, does not
 * cancel. Answers the registration's id and status.
 *
 * It is held to a member's self-service window (`BY_BOOKING_LINK`), and the
 * guest and staff are told as for any cancellation. Any other request answers
 * 404, which reveals nothing.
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
      !verifyRegistrationCancelKey(req.payload, registration.id, key)
    ) {
      throw createRefusalError(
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
