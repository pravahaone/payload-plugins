import type { PayloadRequest, RequestContext } from 'payload'

import { BY_BOOKING_LINK } from '../hooks/assert-within-self-service-window'
import { getReservationOptions } from '../options'

/**
 * Returns the email addresses of the staff a booking at a location concerns:
 * whom the app's `notify` returns for it (`about`), given the location, each
 * once, without `except` (the person who acted). A list of recipients, not a
 * permission.
 */
export const getStaffRecipients = async ({
  about,
  except,
  locationId,
  req,
}: {
  about: 'bookings' | 'stays'
  except?: null | string
  locationId?: null | number | string
  req: PayloadRequest
}): Promise<string[]> => {
  const told = await getReservationOptions(req.payload).notify[about]({
    location: locationId ?? null,
    payload: req.payload,
    req,
  })
  return [...new Set(told.filter((email) => email && email !== except))]
}

/**
 * Returns who cancelled a booking, as a notice to staff names it: its guest,
 * signed in or through the link in their email (`BY_BOOKING_LINK`), a named
 * staff member, a request that lapsed unanswered, or the app itself (an expired
 * checkout, a job) when the write had no user.
 */
export const getCancellerName = (
  req: PayloadRequest,
  customerId: null | number | string | undefined,
  context?: RequestContext,
): string => {
  if (context?.[BY_BOOKING_LINK]) return 'The guest, by the link in their mail'
  if (context?.lapsedRequest) return 'No one: the request lapsed unanswered'
  const user = req.user as
    | null
    | undefined
    | { email?: null | string; id: number | string; name?: null | string }
  if (!user) return 'The site (no one signed in)'
  if (customerId !== undefined && customerId !== null && user.id === customerId)
    return 'The guest'
  return user.name || user.email || 'A member of staff'
}
