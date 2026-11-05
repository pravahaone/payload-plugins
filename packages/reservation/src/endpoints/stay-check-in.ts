import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { isCounterPaymentMethod } from '@pravahaone/payload-payment/lib'
import { readJsonBody, refuse } from '@pravahaone/shared/payload'

import {
  checkInStay,
  checkOutStay,
  houseDay,
  houseStay,
  markStayMissed,
  recordStayPayment,
  undoStayCheckIn,
} from '../server/stay-check-in'
import type { Reservation } from '../types'

const stayId = (req: PayloadRequest): string => {
  const id = req.routeParams?.id as string | undefined
  // server-string: the route always carries the id
  if (!id) throw new APIError('Missing stay id.', 400)
  return String(id)
}

/** A house desk action on one stay: done, then answered with the desk's view of it. */
const stayAction =
  (
    act: (req: PayloadRequest, id: string) => Promise<Reservation>,
  ): Endpoint['handler'] =>
  async (req) => {
    const id = stayId(req)
    await act(req, id)
    return Response.json(await houseStay(req, id))
  }

/**
 * `GET /api/reservations/house/:house?day=YYYY-MM-DD`: one house's day for
 * whoever works its desk: who is arriving, who is
 * in and staying on, who is leaving, on the house's clock; today there
 * when no day is asked.
 */
const houseDayEndpoint: Endpoint = {
  method: 'get',
  path: '/house/:house',
  handler: async (req) =>
    Response.json(
      await houseDay({
        day: req.searchParams?.get('day'),
        houseId: req.routeParams?.house,
        req,
      }),
    ),
}

/** `GET /api/reservations/:id/house`: the house desk's view of one stay. */
const houseStayEndpoint: Endpoint = {
  method: 'get',
  path: '/:id/house',
  handler: async (req) => Response.json(await houseStay(req, stayId(req))),
}

/** `POST /api/reservations/:id/house/check-in`: the guest has come. */
const houseCheckInEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/check-in',
  handler: stayAction(checkInStay),
}

/** `POST /api/reservations/:id/house/undo-check-in`: an arrival stamped by mistake. */
const houseUndoCheckInEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/undo-check-in',
  handler: stayAction(undoStayCheckIn),
}

/** `POST /api/reservations/:id/house/check-out`: the guest has left; the stay is completed. */
const houseCheckOutEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/check-out',
  handler: stayAction(checkOutStay),
}

/** `POST /api/reservations/:id/house/missed`: the guest never came; the stay is a no-show. */
const houseMissedEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/missed',
  handler: stayAction((req, id) => markStayMissed(req, id)),
}

/**
 * `POST /api/reservations/:id/house/payment`: money taken at the house:
 * `{ amount, method, reference? }`, the amount in the smallest unit, the
 * method one a desk is offered, the reference required for a check.
 * Answers `{ gift, stay }`: what of it was recorded as a gift beyond what
 * was owing, and the desk's view of the stay.
 */
const housePaymentEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/payment',
  handler: async (req) => {
    const id = stayId(req)
    const body = await readJsonBody<{
      amount?: unknown
      method?: unknown
      reference?: unknown
    }>(req)
    if (!isCounterPaymentMethod(body?.method)) {
      throw refuse(
        400,
        'reservation.refusals.checkIn.methodNeeded',
        'How was the payment taken?',
      )
    }
    const recorded = await recordStayPayment({
      amount: typeof body?.amount === 'number' ? body.amount : Number.NaN,
      id,
      method: body.method,
      reference:
        typeof body?.reference === 'string' ? body.reference : undefined,
      req,
    })
    return Response.json({
      gift: recorded.gift,
      stay: await houseStay(req, id),
    })
  },
}

/** Every house check-in desk endpoint, as the stays collection mounts them. */
export const STAY_CHECK_IN_ENDPOINTS: Endpoint[] = [
  houseDayEndpoint,
  houseStayEndpoint,
  houseCheckInEndpoint,
  houseUndoCheckInEndpoint,
  houseCheckOutEndpoint,
  houseMissedEndpoint,
  housePaymentEndpoint,
]
