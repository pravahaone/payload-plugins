import { APIError } from 'payload'
import type { Endpoint } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import {
  canManageBookings,
  canCoordinateEventsAnywhere,
  canOverrideCapacityAt,
} from '../access/predicates'
import { confirmWaitingRegistration } from '../server/vouch'
import { REGISTRATIONS_SLUG } from '../slugs'

// server-strings: staff — whoever manages bookings, or the event's
// coordinator, vouches for a registration from the admin panel

const NOT_YOURS =
  'Only whoever looks after bookings, or a coordinator of the event’s location, may vouch for a registration.'

/**
 * The `POST /api/registrations/:id/vouch` endpoint, where whoever manages
 * bookings, or an event coordinator at the event's location, confirms a
 * waiting registration on their word, as when a member says by phone they
 * will bring a check: `{ reason, waitlistIfFull? }`. The reason and the
 * person are recorded on it. Answers with the registration as the caller may
 * read it.
 *
 * Seats are counted: when the event has filled meanwhile the answer is 409,
 * or the registration is waitlisted when `waitlistIfFull` is set. Confirming
 * over capacity is the approve endpoint's.
 */
export const vouchRegistrationEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/vouch',
  handler: async (req) => {
    if (!canManageBookings(req) && !canCoordinateEventsAnywhere(req)) {
      throw new APIError(NOT_YOURS, 403)
    }
    const id = req.routeParams?.id as string | undefined
    if (!id) throw new APIError('Missing registration id.', 400)
    const found = await req.payload
      .findByID({
        collection: REGISTRATIONS_SLUG,
        depth: 0,
        id,
        overrideAccess: true,
        req,
        select: { event: true },
      })
      .catch(() => null)
    if (!found) throw new APIError('Registration not found.', 404)
    if (!(await canOverrideCapacityAt(req, found.event))) {
      throw new APIError(NOT_YOURS, 403)
    }
    const body = await readJsonBody<{
      reason?: unknown
      waitlistIfFull?: unknown
    }>(req)
    const vouched = await confirmWaitingRegistration({
      id: String(id),
      reason: typeof body?.reason === 'string' ? body.reason : '',
      req,
      waitlistIfFull: body?.waitlistIfFull === true,
    })
    return Response.json(
      await req.payload.findByID({
        collection: REGISTRATIONS_SLUG,
        depth: 0,
        disableErrors: true,
        id: vouched.id,
        overrideAccess: false,
        req,
      }),
    )
  },
}
