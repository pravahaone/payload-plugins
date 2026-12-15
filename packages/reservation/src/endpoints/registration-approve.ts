import { APIError, isolateObjectProperty, type Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import { readJsonBody, withTransaction } from '@pravahaone/shared/payload'

import {
  canManageBookings,
  canCoordinateEventsAnywhere,
  canOverrideCapacityAt,
} from '../access/predicates'
import { lockEvent } from '../server/registration-placement'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

// server-strings: staff — whoever manages bookings, or the event's
// coordinator, approves a registration from the admin panel

const NOT_YOURS =
  'Only whoever looks after bookings, or a coordinator of the event’s location, may approve a registration.'

/**
 * The `POST /api/registrations/:id/approve` endpoint, where whoever manages
 * bookings, or an event coordinator at the event's location, confirms a
 * waitlisted or pending registration regardless of capacity, with a reason
 * recorded on it. Answers with the registration as the caller may read it.
 *
 * It is the only way to confirm over capacity: a status set to confirmed by
 * hand is refused where the party does not fit
 * (`assertCanConfirmRegistration`).
 */
export const approveRegistrationEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/approve',
  handler: async (req) => {
    // Anyone who could never approve is refused before anything is read.
    if (!canManageBookings(req) && !canCoordinateEventsAnywhere(req)) {
      throw new APIError(NOT_YOURS, 403)
    }
    const id = req.routeParams?.id as string | undefined
    if (!id) throw new APIError('Missing registration id.', 400)

    const body = await readJsonBody<{ reason?: string }>(req)
    const reason = body?.reason?.trim()
    if (!reason) {
      throw new APIError(
        'A reason is required to confirm a registration over capacity; it is recorded on the registration.',
        400,
      )
    }

    // The status is read again under the event's lock, which a cancellation
    // takes too: a registration cancelled since the first read stays so.
    const approved = await withTransaction(req, async () => {
      const found = await req.payload
        .findByID({
          collection: REGISTRATIONS_SLUG,
          id: String(id),
          depth: 0,
          overrideAccess: true,
          req,
        })
        .catch(() => null)
      if (!found) throw new APIError('Registration not found.', 404)
      if (!(await canOverrideCapacityAt(req, found.event))) {
        throw new APIError(NOT_YOURS, 403)
      }
      const event = await req.payload
        .findByID({
          collection: EVENTS_SLUG,
          id: getId(found.event),
          depth: 0,
          overrideAccess: true,
          req,
        })
        .catch(() => null)
      if (!event) throw new APIError('The event no longer exists.', 404)
      await lockEvent(req, event.id)
      const registration = (await req.payload.findByID({
        collection: REGISTRATIONS_SLUG,
        id: found.id,
        depth: 0,
        overrideAccess: true,
        req,
      })) as Registration
      if (
        registration.status !== 'waitlisted' &&
        registration.status !== 'pending'
      ) {
        throw new APIError(
          req.t(
            (registration.status === 'cancelled'
              ? 'reservation:registrations.approveCancelled'
              : 'reservation:registrations.approveConfirmed') as never,
          ),
          409,
        )
      }
      await req.payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        context: { skipRegistrationHooks: true },
        data: { overrideReason: reason, status: 'confirmed' },
        depth: 0,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      })
      return registration.id
    })
    return Response.json(
      await req.payload.findByID({
        collection: REGISTRATIONS_SLUG,
        depth: 0,
        disableErrors: true,
        id: approved,
        overrideAccess: false,
        req,
      }),
    )
  },
}
