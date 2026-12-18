import type { Payload, PayloadRequest } from 'payload'

import { getSiteTimezone } from '@pravahaone/shared'

import { LOCATIONS_SLUG } from '../slugs'
import type { Event } from '../types'

/**
 * Returns the time zone a location's times are written in: its own, else, for a
 * location given as a bare id or none, the app's (`getSiteTimezone`), never the
 * zone of whatever renders them.
 */
export const getLocationTimezone = (
  payload: Payload,
  location: unknown,
): string => {
  const own =
    location && typeof location === 'object' && 'timezone' in location
      ? location.timezone
      : undefined
  return typeof own === 'string' && own ? own : getSiteTimezone(payload)
}

/**
 * Returns the time zone an event's times are written in: its location's, read
 * when the event holds only the id, else the app's
 * `admin.timezones.defaultTimezone`. A stay, or a location's bare id under
 * `location`, is read the same way.
 */
export const getEventTimezone = async (
  payload: Payload,
  event:
    | null
    | number
    | string
    | undefined
    | { location?: Event['location'] | number | string },
  req?: PayloadRequest,
): Promise<string> => {
  const location =
    event && typeof event === 'object' ? event.location : undefined
  if (!location || typeof location === 'object') {
    return getLocationTimezone(payload, location)
  }
  const read = await payload
    .findByID({
      collection: LOCATIONS_SLUG,
      depth: 0,
      id: location,
      overrideAccess: true,
      req,
      select: { timezone: true },
    })
    .catch(() => null)
  return getLocationTimezone(payload, read)
}
