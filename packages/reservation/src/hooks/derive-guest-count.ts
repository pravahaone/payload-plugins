import type { CollectionBeforeValidateHook } from 'payload'

import type { Reservation, Registration } from '../types'

/**
 * Sets `guestCount` to the party's entries plus the requester on every save.
 * The field is `payload-reserve`'s and feeds its capacity check, so it stays,
 * read-only in the admin panel. Runs in `beforeValidate`, ahead of any hook
 * that reads the count.
 */
export const deriveGuestCount: CollectionBeforeValidateHook<
  Reservation | Registration
> = ({ data }) => {
  if (!data) return data

  const party = Array.isArray(data.party) ? data.party : []
  return { ...data, guestCount: party.length + 1 }
}
