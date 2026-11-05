import type { CollectionBeforeChangeHook } from 'payload'

import type { Reservation } from '../types'

/**
 * Sets `checkedOutAt` and `checkedOutBy` when a stay becomes `completed`
 * without them: the house's check-in desk records the departure itself, but the
 * admin panel's calendar changes only the status.
 */
export const stampCheckOut: CollectionBeforeChangeHook<Reservation> = ({
  data,
  originalDoc,
  req,
}) => {
  if (data?.status !== 'completed') return data
  if (originalDoc?.status === 'completed') return data
  if (data.checkedOutAt ?? originalDoc?.checkedOutAt) return data
  return {
    ...data,
    checkedOutAt: new Date().toISOString(),
    checkedOutBy: req.user?.id ?? null,
  }
}
