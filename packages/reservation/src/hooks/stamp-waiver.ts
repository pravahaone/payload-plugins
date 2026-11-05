import type { CollectionBeforeChangeHook } from 'payload'

import type { Reservation } from '../types'

/**
 * Sets `waiverAcceptedAt` when the waiver flag turns on, a time the guest
 * cannot set.
 */
export const stampWaiverAcceptedAt: CollectionBeforeChangeHook<Reservation> = ({
  data,
  originalDoc,
}) => {
  const wasAccepted = Boolean(originalDoc?.waiverAccepted)
  const isNowAccepted = Boolean(data?.waiverAccepted)

  if (!wasAccepted && isNowAccepted) {
    return { ...data, waiverAcceptedAt: new Date().toISOString() }
  }

  return data
}
