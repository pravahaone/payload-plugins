import type { Payload, PayloadRequest } from 'payload'

import { siteZoneOf } from '@pravahaone/shared'

import { LOCATIONS_SLUG } from '../slugs'
import type { Event } from '../types'

/**
 * The zone a place's times are written in: its own, else, for a location
 * given as a bare id or none, the site's (`siteZoneOf`), never the zone
 * of whatever renders them.
 */
export const placeZone = (payload: Payload, location: unknown): string => {
  const own =
    location && typeof location === 'object' && 'timeZone' in location
      ? location.timeZone
      : undefined
  return typeof own === 'string' && own ? own : siteZoneOf(payload)
}

/**
 * Returns the time zone an event's times are written in: its location's, read
 * when the event holds only the id, else the app's
 * `admin.timezones.defaultTimezone`.
 */
export const eventTimeZone = async (
  payload: Payload,
  event: null | number | string | undefined | Pick<Event, 'location'>,
  req?: PayloadRequest,
): Promise<string> => {
  const location =
    event && typeof event === 'object' ? event.location : undefined
  if (!location || typeof location === 'object') {
    return placeZone(payload, location)
  }
  const read = await payload
    .findByID({
      collection: LOCATIONS_SLUG,
      depth: 0,
      id: location,
      overrideAccess: true,
      req,
      select: { timeZone: true },
    })
    .catch(() => null)
  return placeZone(payload, read)
}
