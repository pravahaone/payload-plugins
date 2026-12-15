import { APIError } from 'payload'
import type { Endpoint } from 'payload'

import {
  readJsonBody,
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import {
  checkInAttendees,
  isCheckInPaymentMethod,
  recordCheckInPayment,
  recordCheckInWaiver,
  undoCheckIn,
} from '../server/check-in'
import {
  getCheckInAnswer,
  getCheckInAnswerByCode,
} from '../server/get-check-in-answer'

/**
 * The `POST /api/registrations/:id/check-in` endpoint, where staff check in the
 * people present for one session: `{ session, attendees }`, the attendees by
 * the ids the check-in desk lists (`registrant`, or a party member's id).
 * Answers with the desk's view of the registration (`getCheckInAnswer`). A
 * person already checked in for the session is left as is, so a repeated scan
 * does no harm.
 */
export const checkInEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/check-in',
  handler: async (req) => {
    const id = req.routeParams?.id as string | undefined
    // server-string: the route always carries the id
    if (!id) throw new APIError('Missing registration id.', 400)
    const body = await readJsonBody<{ attendees?: unknown; session?: unknown }>(
      req,
    )
    const sessionId = typeof body?.session === 'string' ? body.session : ''
    const attendeeIds = Array.isArray(body?.attendees)
      ? body.attendees.filter(
          (attendee): attendee is string => typeof attendee === 'string',
        )
      : []
    if (!sessionId || attendeeIds.length === 0) {
      throw createRefusalError(
        400,
        'reservation.refusals.checkIn.namesNeeded',
        'A session and at least one name are needed.',
      )
    }
    const registration = await checkInAttendees({
      attendeeIds,
      id: String(id),
      req,
      sessionId,
    })
    return Response.json(await getCheckInAnswer(req, registration.id))
  },
}

/**
 * The `DELETE /api/registrations/:id/check-in/:checkInId` endpoint, where staff
 * undo one check-in. Answers with the check-in desk's view of the registration.
 */
export const undoCheckInEndpoint: Endpoint = {
  method: 'delete',
  path: '/:id/check-in/:checkInId',
  handler: async (req) => {
    const id = req.routeParams?.id as string | undefined
    const checkInId = req.routeParams?.checkInId as string | undefined
    if (!id || !checkInId) {
      // server-string: the route always carries both
      throw new APIError('Missing registration or check-in id.', 400)
    }
    const registration = await undoCheckIn({
      checkInId: String(checkInId),
      id: String(id),
      req,
    })
    return Response.json(await getCheckInAnswer(req, registration.id))
  },
}

/**
 * The `POST /api/registrations/:id/check-in-payment` endpoint, where staff
 * record money taken at the check-in desk: `{ amount, method, reference? }`,
 * the amount in the currency's smallest unit, the method one the desk offers
 * (cash, check, card, Zelle, PayPal, other), and the reference required for a
 * check. Answers with the desk's view of the registration, with the new payment
 * entry and the payment status updated.
 */
export const checkInPaymentEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/check-in-payment',
  handler: async (req) => {
    const id = req.routeParams?.id as string | undefined
    // server-string: the route always carries the id
    if (!id) throw new APIError('Missing registration id.', 400)
    const body = await readJsonBody<{
      amount?: unknown
      method?: unknown
      reference?: unknown
    }>(req)
    if (!isCheckInPaymentMethod(body?.method)) {
      throw createRefusalError(
        400,
        'reservation.refusals.checkIn.methodNeeded',
        'How was the payment taken?',
      )
    }
    const registration = await recordCheckInPayment({
      amount: typeof body?.amount === 'number' ? body.amount : Number.NaN,
      id: String(id),
      method: body.method,
      reference:
        typeof body?.reference === 'string' ? body.reference : undefined,
      req,
    })
    return Response.json(await getCheckInAnswer(req, registration.id))
  },
}

/**
 * The `POST /api/registrations/:id/check-in-waiver` endpoint, where staff
 * record that the guest accepted the event's waiver at the check-in desk: `{
 * locale }`, the language it was read in. Answers with the desk's view of the
 * registration, the acceptance recording the staff member as its witness.
 */
export const checkInWaiverEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/check-in-waiver',
  handler: async (req) => {
    const id = req.routeParams?.id as string | undefined
    // server-string: the route always carries the id
    if (!id) throw new APIError('Missing registration id.', 400)
    const body = await readJsonBody<{ locale?: unknown }>(req)
    const registration = await recordCheckInWaiver({
      id: String(id),
      locale: isSiteLocale(req.payload, body?.locale)
        ? body.locale
        : getDefaultLocale(req.payload),
      req,
    })
    return Response.json(await getCheckInAnswer(req, registration.id))
  },
}

/**
 * The `GET /api/registrations/ticket/:code/check-in` endpoint: the check-in
 * desk's view of the registration a scanned ticket names, for whoever works the
 * desk. `?locale=` sets the language of the event and its sessions. A code this
 * server did not issue answers 404.
 */
export const checkInByCodeEndpoint: Endpoint = {
  method: 'get',
  path: '/ticket/:code/check-in',
  handler: async (req) =>
    Response.json(
      await getCheckInAnswerByCode(
        req,
        (req.routeParams?.code as string | undefined) ?? '',
      ),
    ),
}
