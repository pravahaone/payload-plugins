import type { PayloadRequest, RequestContext } from 'payload'

import { BY_BOOKING_LINK } from '../hooks/enforce-cancellation-window'
import { reservationOptions } from '../options'

/**
 * The addresses of the staff a booking at a location concerns: whom the
 * site's `notify` names for it (`about`), asked with the location, once
 * each, without `except` (the person who acted, who needs no telling).
 * Under Pravaha that is whoever may act on it there.
 * A list of recipients, not a grant.
 */
export const staffToTell = async ({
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
  const told = await reservationOptions(req.payload).notify[about]({
    location: locationId ?? null,
    payload: req.payload,
    req,
  })
  return [...new Set(told.filter((email) => email && email !== except))]
}

/**
 * Who cancelled a booking, as a notice to staff names it: its guest,
 * signed in or by the link their mail carries (`BY_BOOKING_LINK`), a named
 * member of staff, a request that lapsed unanswered, or the site itself
 * (an expired checkout, a job) when the write had no user.
 */
export const cancelledBy = (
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
