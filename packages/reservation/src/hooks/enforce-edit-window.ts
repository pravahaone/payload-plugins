import type { CollectionBeforeChangeHook } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { looksAfterBooking } from '../access/predicates'
import { withinSelfServiceWindow } from '../lib/window'
import type { Reservation } from '../types'
import type { DeadlineResolver } from './resolve-deadline'

/**
 * The detail fields a guest may edit only outside the self-service
 * deadline: the ones the module adds beside the plugin's own, which the
 * schedule check does not know. Same deadline resolver as the
 * cancellation window, so the two never disagree about one booking; same
 * staff exemption; no user means the local API, never a guest.
 */
export const enforceEditWindow = ({
  fields,
  resolveDeadlineHours,
}: {
  /** The field names to gate. */
  fields: readonly string[]
  resolveDeadlineHours: DeadlineResolver
}): CollectionBeforeChangeHook<Reservation> => {
  return async ({ context, data, operation, originalDoc, req }) => {
    if (context?.skipReservationHooks || context?.checkInWrite) return data
    if (operation !== 'update') return data
    if (!data) return data

    if (!req.user || looksAfterBooking(req, originalDoc)) return data

    const startTime = originalDoc?.startTime
    if (!startTime) return data

    const touched = fields.some(
      (field) =>
        field in data &&
        Reflect.get(data, field) !==
          (originalDoc && Reflect.get(originalDoc, field)),
    )
    if (!touched) return data

    const deadlineHours = await resolveDeadlineHours({ data, originalDoc, req })
    if (withinSelfServiceWindow(startTime, deadlineHours)) return data

    throw refuse(
      400,
      'reservation.refusals.tooLateToEdit',
      `Changes to these details require at least ${deadlineHours} hours notice before check-in. It is too late to edit this one yourself. Contact a coordinator if this needs to change.`,
      { hours: deadlineHours },
    )
  }
}
