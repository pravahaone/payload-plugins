import type { Payload } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import type { Registration } from '../types'

/**
 * Returns the language a registration's guest is emailed in: the member's
 * preferred one, else the language on a hosted guest's booking, else the app's
 * default. `registration` is read at depth 1, so its member is populated.
 */
export const getGuestLocale = (
  payload: Payload,
  registration: Registration,
): string => {
  const member =
    typeof registration.customer === 'object' && registration.customer
      ? registration.customer
      : null
  const wanted = member?.preferredLocale ?? registration.guest?.locale
  return isSiteLocale(payload, wanted) ? wanted : getDefaultLocale(payload)
}
