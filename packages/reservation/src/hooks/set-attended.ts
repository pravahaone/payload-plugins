import type { CollectionBeforeChangeHook } from 'payload'

import type { Registration } from '../types'

/**
 * Sets the `attended` status from the check-ins, never by hand: a confirmed
 * registration with a check-in is `attended`, one whose check-ins were all
 * undone is `confirmed` again, and `attended` written without a check-in is put
 * back to what it was. A cancelled or waitlisted registration has no check-ins,
 * since the check-in desk refuses it.
 */
export const setAttended: CollectionBeforeChangeHook<Registration> = ({
  data,
  operation,
  originalDoc,
}) => {
  if (!data) return data
  const rows = (data.checkIns ?? originalDoc?.checkIns ?? []) as unknown[]
  const previous = (originalDoc?.status ?? null) as null | string
  const requested = data.status ?? previous

  if (rows.length > 0) {
    if (requested === 'confirmed' || requested === 'attended') {
      return { ...data, status: 'attended' }
    }
    return data
  }
  if (requested === 'attended') {
    // No check-in: a hand-set `attended` keeps the status it had; an
    // `attended` whose check-ins were undone is confirmed again.
    return {
      ...data,
      status:
        operation !== 'create' && previous && previous !== 'attended'
          ? previous
          : 'confirmed',
    }
  }
  return data
}
