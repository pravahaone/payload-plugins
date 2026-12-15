import { APIError, isolateObjectProperty } from 'payload'
import type { Endpoint, PayloadRequest } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { BY_BOOKING_LINK } from '../hooks/assert-within-self-service-window'
import { verifyStayLinkKey } from '../server/stay-link'
import { RESERVATIONS_SLUG } from '../slugs'
import type { Reservation } from '../types'

/**
 * Returns the stay in the route, opened with the key its visitor's email
 * carried (`?key=`). The key proves the email was received, so it works also
 * after an account claimed the stay. Only a visitor's own stay is emailed one;
 * anything else answers 404, which reveals nothing.
 */
const resolveVisitorStay = async (
  req: PayloadRequest,
): Promise<Reservation> => {
  const id = req.routeParams?.id
  // server-string: a request no page sends
  if (typeof id !== 'string' || !id) throw new APIError('Which stay?', 400)
  const stay = (await req.payload.findByID({
    collection: RESERVATIONS_SLUG,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
  })) as null | Reservation
  if (!stay || !verifyStayLinkKey(req.payload, stay.id, req.query?.key)) {
    throw createRefusalError(
      404,
      'reservation.refusals.bookingNotFound',
      'Booking not found.',
    )
  }
  return stay
}

/**
 * Returns a visitor's stay as its page shows it: the nights, the house by name
 * in the request's language with its time zone, the number of guests, the
 * status and the payment. The guest's details, the room and staff notes are
 * left out.
 */
const getVisitorStay = async (req: PayloadRequest, id: number | string) => {
  const stay = (await req.payload.findByID({
    collection: RESERVATIONS_SLUG,
    depth: 1,
    id,
    overrideAccess: true,
    req,
  })) as Reservation
  const house =
    stay.location && typeof stay.location === 'object'
      ? (stay.location as {
          id: number | string
          name?: string
          timezone?: null | string
        })
      : null
  const payment = stay.payment
  return {
    endTime: stay.endTime,
    guestCount: stay.guestCount,
    id: stay.id,
    location: house
      ? {
          id: house.id,
          name: house.name ?? '',
          timezone: house.timezone ?? null,
        }
      : null,
    payment: payment
      ? {
          amountAgreed: payment.amountAgreed,
          amountPaid: payment.amountPaid,
          currency: payment.currency,
          declaredMethod: payment.declaredMethod,
          settlement: payment.settlement,
          status: payment.status,
        }
      : null,
    startTime: stay.startTime,
    status: stay.status,
  }
}

/**
 * The `GET /api/reservations/:id/view?key=` endpoint: a visitor's stay, opened
 * with its link's key.
 */
export const viewVisitorStayEndpoint: Endpoint = {
  method: 'get',
  path: '/:id/view',
  handler: async (req) => {
    const { id } = await resolveVisitorStay(req)
    // answer: the stay without an account or the guest's details
    return Response.json(await getVisitorStay(req, id))
  },
}

/**
 * The `POST /api/reservations/:id/cancel?key=` endpoint, where a visitor
 * cancels their stay from its link, held to a member's self-service window
 * (`BY_BOOKING_LINK`). The guest and the coordinators are told as for any
 * cancelled stay. Answers the stay as its page shows it.
 */
export const cancelVisitorStayEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/cancel',
  handler: async (req) => {
    const { id } = await resolveVisitorStay(req)
    await req.payload.update({
      collection: RESERVATIONS_SLUG,
      context: { [BY_BOOKING_LINK]: true },
      data: { status: 'cancelled' },
      depth: 0,
      id,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    // answer: the stay without an account or the guest's details
    return Response.json(await getVisitorStay(req, id))
  },
}
