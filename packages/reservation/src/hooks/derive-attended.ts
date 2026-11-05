import type { CollectionBeforeChangeHook } from 'payload'

import type { Registration } from '../types'

/**
 * `attended` is read off the check-in rows, never set by hand: a confirmed registration with at least one row is
 * `attended`; one whose rows were all undone is `confirmed` again; a
 * status of `attended` written without a row is put back to what it
 * was. A cancelled or waitlisted registration has no rows, because the
 * desk refuses it.
 */
export const deriveAttended: CollectionBeforeChangeHook<Registration> = ({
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
    // No row: a hand-set `attended` keeps the status it had; an
    // `attended` whose rows were undone is confirmed again.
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
