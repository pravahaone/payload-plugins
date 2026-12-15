import type { CollectionBeforeChangeHook } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { canActOnBooking } from '../access/predicates'
import { isWithinSelfServiceWindow } from '../lib/is-within-self-service-window'
import type { Reservation } from '../types'
import type { DeadlineResolver } from './resolve-deadline'

/**
 * Refuses a guest's change to `fields` past the self-service deadline: the
 * fields this plugin adds to a stay, which the schedule check
 * (`assertWithinSelfServiceWindow`) does not cover. It uses the same deadline
 * as that check, so the two never disagree about one booking. Staff and the
 * Local API (no user) pass.
 */
export const assertWithinEditWindow = ({
  fields,
  resolveDeadlineHours,
}: {
  /** The names of the fields to check. */
  fields: readonly string[]
  resolveDeadlineHours: DeadlineResolver
}): CollectionBeforeChangeHook<Reservation> => {
  return async ({ context, data, operation, originalDoc, req }) => {
    if (context?.skipReservationHooks || context?.checkInWrite) return data
    if (operation !== 'update') return data
    if (!data) return data

    if (!req.user || canActOnBooking(req, originalDoc)) return data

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
    if (isWithinSelfServiceWindow(startTime, deadlineHours)) return data

    throw createRefusalError(
      400,
      'reservation.refusals.tooLateToEdit',
      `Changes to these details require at least ${deadlineHours} hours notice before check-in. It is too late to edit this one yourself. Contact a coordinator if this needs to change.`,
      { hours: deadlineHours },
    )
  }
}
