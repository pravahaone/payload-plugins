import type { PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'

import { getReservationOptions } from '../options'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_ROOMS_SLUG,
} from '../slugs'

/** The links a deadline is read from, on a stay or a registration. */
type BookingLinks = {
  event?: unknown
  resource?: unknown
  registration?: unknown
}

/**
 * A function that returns the self-service deadline, in hours, for one
 * booking: the most specific override, else the app's default. A location may
 * override it for every booking there; an event for its registrations, ahead
 * of its location. The lookups use `overrideAccess`, since this is a rule
 * about a document, not a read for the user; they run in the request's
 * transaction, and a missing document is no override.
 */
export type DeadlineResolver = (args: {
  data?: BookingLinks | null
  originalDoc?: BookingLinks | null
  req: PayloadRequest
}) => Promise<number>

const positiveOverride = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined

/** Returns a location's own deadline override, when it has one. */
const locationDeadlineHours = async (
  req: PayloadRequest,
  locationValue: unknown,
): Promise<number | undefined> => {
  const locationId = getId(locationValue)
  if (!locationId) return undefined

  const location = await req.payload.findByID({
    collection: LOCATIONS_SLUG,
    id: locationId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  return positiveOverride(
    (location as { selfServiceDeadlineHours?: unknown } | null)
      ?.selfServiceDeadlineHours,
  )
}

/**
 * Returns a stay's deadline: the event's when the stay was booked with a
 * registration, else the override of the room's location, else the default. The
 * top-level `resource` is always set.
 */
export const resolveStayDeadlineHours: DeadlineResolver = async ({
  data,
  originalDoc,
  req,
}) => {
  const registrationId = getId(data?.registration ?? originalDoc?.registration)
  if (registrationId) {
    const registration = await req.payload.findByID({
      collection: REGISTRATIONS_SLUG,
      id: registrationId,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
    if (registration) {
      return resolveRegistrationDeadlineHours({
        data: registration as never,
        req,
      })
    }
  }

  const fallback = getReservationOptions(req.payload).deadlines.selfServiceHours
  const resourceId = getId(data?.resource ?? originalDoc?.resource)
  if (!resourceId) return fallback

  const room = await req.payload.findByID({
    collection: STAY_ROOMS_SLUG,
    id: resourceId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  const fromLocation = await locationDeadlineHours(
    req,
    (room as { location?: unknown } | null)?.location,
  )
  return fromLocation ?? fallback
}

/**
 * Returns a registration's deadline: the event's own override, else its
 * location's, else the default.
 */
export const resolveRegistrationDeadlineHours: DeadlineResolver = async ({
  data,
  originalDoc,
  req,
}) => {
  const fallback = getReservationOptions(req.payload).deadlines.selfServiceHours
  const eventId = getId(data?.event ?? originalDoc?.event)
  if (!eventId) return fallback

  const event = await req.payload.findByID({
    collection: EVENTS_SLUG,
    id: eventId,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  const eventOverride = positiveOverride(
    (event as { selfServiceDeadlineHours?: unknown } | null)
      ?.selfServiceDeadlineHours,
  )
  if (eventOverride !== undefined) return eventOverride

  const fromLocation = await locationDeadlineHours(
    req,
    (event as { location?: unknown } | null)?.location,
  )
  return fromLocation ?? fallback
}
