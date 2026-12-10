import { APIError } from 'payload'
import type { CollectionBeforeValidateHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { confirmStays, coordinateStaysAt } from '../access/predicates'
import { stayAskedWaiver } from '../server/waiver'
import { STAY_ROOMS_SLUG } from '../slugs'
import type { Reservation, StayRoom } from '../types'

// server-strings: staff — a coordinator or an administrator confirms a stay from the admin panel

/** The default status machine's confirm status; the instance does not override the machine. */
const CONFIRMED_STATUS = 'confirmed'

/**
 * Who may confirm a stay: whoever may confirm one anywhere
 * (`reservation.confirmStays`), or a stay coordinator whose grant names
 * the location the assigned room belongs to. The plugin's owner mode is a visibility
 * convenience, not a gate, so the gate is here. A room must be assigned
 * first, and the guest must have accepted the waiver where one is asked; the waiver is not a
 * required field, because a pending request exists before it is signed
 * and a coordinator may correct a pending request without one. Runs on
 * every move to confirmed, and on an already confirmed booking only when
 * the status itself changes.
 */
export const enforceApproval: CollectionBeforeValidateHook<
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

  const resourceId = idOf(data.resource ?? originalDoc?.resource)
  const room = resourceId
    ? await req.payload.findByID({
        collection: STAY_ROOMS_SLUG,
        id: resourceId,
        depth: 0,
        overrideAccess: true,
        req,
      })
    : null
  const locationId = idOf((room as null | StayRoom)?.location)

  // A stay asks the waiver frozen for it; one placed in the panel, which
  // froze none, asks what its type and location say, and one booked with
  // a registration follows the event, which asked none if it froze none.
  const waiverAsked =
    idOf(data.waiverSnapshot ?? originalDoc?.waiverSnapshot) !== undefined ||
    (idOf(data.registration ?? originalDoc?.registration) === undefined &&
      Boolean(
        await stayAskedWaiver(req, {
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

  if (confirmStays(req)) return data

  if (!resourceId) {
    throw new APIError(
      'A reservation cannot be confirmed before a room has been assigned.',
      400,
    )
  }

  if (!req.user || !coordinateStaysAt(req, locationId)) {
    throw new APIError(
      "Only this location's coordinator, or someone who may confirm a stay anywhere, may confirm a reservation.",
      403,
    )
  }

  return data
}
