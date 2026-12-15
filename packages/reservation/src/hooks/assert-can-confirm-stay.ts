import { APIError } from 'payload'
import type { CollectionBeforeValidateHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { canConfirmStays, canCoordinateStaysAt } from '../access/predicates'
import { resolveStayWaiver } from '../server/waiver'
import { STAY_ROOMS_SLUG } from '../slugs'
import type { Reservation, StayRoom } from '../types'

// server-strings: staff — a coordinator, or whoever may confirm stays, confirms
// a stay from the admin panel

/**
 * The confirmed status of `payload-reserve`, whose default statuses the plugin
 * keeps.
 */
const CONFIRMED_STATUS = 'confirmed'

/**
 * Refuses to confirm a stay unless the user may confirm stays anywhere
 * (`confirmStays`) or coordinates stays at the location of the assigned room,
 * which a coordinator must assign first. Where a waiver is asked, the guest
 * must have accepted it. Runs on every change to `confirmed`, and on a
 * confirmed stay only when the status itself changes.
 *
 * The waiver is not a required field, since a pending request exists before it
 * is signed and a coordinator may correct one without it. The owner mode of
 * `payload-reserve` only filters what is shown, so the check is here.
 */
export const assertCanConfirmStay: CollectionBeforeValidateHook<
  Reservation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  if (operation !== 'create' && operation !== 'update') return data

  const nextStatus = data.status ?? originalDoc?.status
  if (nextStatus !== CONFIRMED_STATUS) return data

  const wasAlreadyConfirmed = originalDoc?.status === CONFIRMED_STATUS
  const statusIsChangingNow =
    'status' in data && data.status !== originalDoc?.status
  if (wasAlreadyConfirmed && !statusIsChangingNow) return data

  const resourceId = getId(data.resource ?? originalDoc?.resource)
  const room = resourceId
    ? await req.payload.findByID({
        collection: STAY_ROOMS_SLUG,
        id: resourceId,
        depth: 0,
        overrideAccess: true,
        req,
      })
    : null
  const locationId = getId((room as null | StayRoom)?.location)

  // A stay made in the admin panel froze no waiver, so it asks what its type
  // and location ask; one booked with a registration follows the event.
  const waiverAsked =
    getId(data.waiverSnapshot ?? originalDoc?.waiverSnapshot) !== undefined ||
    (getId(data.registration ?? originalDoc?.registration) === undefined &&
      Boolean(
        await resolveStayWaiver(req, {
          location: locationId,
          stayType: data.service ?? originalDoc?.service,
        }),
      ))
  if (waiverAsked && !(data.waiverAccepted ?? originalDoc?.waiverAccepted)) {
    throw new APIError(
      'A reservation cannot be confirmed until the guest has accepted the liability waiver.',
      400,
    )
  }

  if (canConfirmStays(req)) return data

  if (!resourceId) {
    throw new APIError(
      'A reservation cannot be confirmed before a room has been assigned.',
      400,
    )
  }

  if (!req.user || !canCoordinateStaysAt(req, locationId)) {
    throw new APIError(
      "Only this location's coordinator, or someone who may confirm a stay anywhere, may confirm a reservation.",
      403,
    )
  }

  return data
}
