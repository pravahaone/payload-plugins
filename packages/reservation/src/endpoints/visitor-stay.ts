import { APIError, isolateObjectProperty } from 'payload'
import type { Endpoint, PayloadRequest } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { BY_BOOKING_LINK } from '../hooks/enforce-cancellation-window'
import { verifyStayLinkKey } from '../server/stay-link'
import { RESERVATIONS_SLUG } from '../slugs'
import type { Reservation } from '../types'

/**
 * The stay in the route, opened by the key its visitor's mail carried
 * (`?key=`), which still opens it once an account
 * has claimed it: the key proves the mail was received. Only a visitor's
 * own stay is ever mailed one; anything else is not found, which tells
 * nothing.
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
  if (
    !stay ||
    !verifyStayLinkKey(req.payload.secret, stay.id, req.query?.key)
  ) {
    throw refuse(
      404,
      'reservation.refusals.bookingNotFound',
      'Booking not found.',
    )
  }
  return stay
}

/**
 * A visitor's stay as its page shows it: the nights, the house by name in
 * the request's language with its zone, how many stay, the status and the
 * money; the guest's own details, the room and the staff's notes stay out.
 */
const readVisitorView = async (req: PayloadRequest, id: number | string) => {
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
          timeZone?: null | string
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
          timeZone: house.timeZone ?? null,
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
    // answer: a projection of the stay that names no account and none of the guest's details
    return Response.json(await readVisitorView(req, id))
  },
}

/**
 * `POST /api/reservations/:id/cancel?key=`: a visitor cancels their stay
 * from its link, held to the window a member is (`BY_BOOKING_LINK`); the
 * guest and the coordinators are told as for any cancelled stay. Answers
 * the stay as its page shows it.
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
    // answer: a projection of the stay that names no account and none of the guest's details
    return Response.json(await readVisitorView(req, id))
  },
}
