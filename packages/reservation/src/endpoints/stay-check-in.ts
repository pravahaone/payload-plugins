import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { isCounterPaymentMethod } from '@pravahaone/payload-payment/lib'
import { readJsonBody, createRefusalError } from '@pravahaone/shared/payload'

import {
  checkInStay,
  checkOutStay,
  getHouseDay,
  getHouseStay,
  recordStayNoShow,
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

/**
 * Returns the handler of a check-in desk action on one stay, which answers with
 * the desk's view of the stay.
 */
const stayAction =
  (
    act: (req: PayloadRequest, id: string) => Promise<Reservation>,
  ): Endpoint['handler'] =>
  async (req) => {
    const id = stayId(req)
    await act(req, id)
    return Response.json(await getHouseStay(req, id))
  }

/**
 * The `GET /api/reservations/house/:house?day=YYYY-MM-DD` endpoint: one house's
 * day for whoever works its check-in desk (who is arriving, staying on and
 * leaving), in the house's time zone; today there when no day is given.
 */
const houseDayEndpoint: Endpoint = {
  method: 'get',
  path: '/house/:house',
  handler: async (req) =>
    Response.json(
      await getHouseDay({
        day: req.searchParams?.get('day'),
        houseId: req.routeParams?.house,
        req,
      }),
    ),
}

/**
 * The `GET /api/reservations/:id/house` endpoint: the house check-in desk's
 * view of one stay.
 */
const houseStayEndpoint: Endpoint = {
  method: 'get',
  path: '/:id/house',
  handler: async (req) => Response.json(await getHouseStay(req, stayId(req))),
}

/**
 * The `POST /api/reservations/:id/house/check-in` endpoint, which records the
 * guest's arrival.
 */
const houseCheckInEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/check-in',
  handler: stayAction(checkInStay),
}

/**
 * The `POST /api/reservations/:id/house/undo-check-in` endpoint, which undoes
 * an arrival recorded by mistake.
 */
const houseUndoCheckInEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/undo-check-in',
  handler: stayAction(undoStayCheckIn),
}

/**
 * The `POST /api/reservations/:id/house/check-out` endpoint, which records the
 * guest's departure and completes the stay.
 */
const houseCheckOutEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/check-out',
  handler: stayAction(checkOutStay),
}

/**
 * The `POST /api/reservations/:id/house/missed` endpoint, which marks a guest
 * who never came as a no-show.
 */
const houseMissedEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/house/missed',
  handler: stayAction((req, id) => recordStayNoShow(req, id)),
}

/**
 * The `POST /api/reservations/:id/house/payment` endpoint, which records money
 * taken at the house: `{ amount, method, reference? }`, the amount in the
 * currency's smallest unit, the method one the desk offers, and the reference
 * required for a check. Answers `{ donation, stay }`: the part recorded as a
 * donation beyond what was owed, and the desk's view of the stay.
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
      throw createRefusalError(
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
      donation: recorded.donation,
      stay: await getHouseStay(req, id),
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
