import type {
  Access,
  CollectionConfig,
  FieldAccess,
  Payload,
  PayloadRequest,
  Where,
} from 'payload'

import { getId } from '@pravahaone/shared'
import {
  requirePermissionAnswer,
  buildPublishedWhere,
} from '@pravahaone/shared/payload'

import { getReservationOptions, type ReservationAccess } from '../options'
import { RESERVATION_LOCATION_PERMISSIONS } from '../roles'
import { EVENTS_SLUG, STAY_ROOMS_SLUG } from '../slugs'

/**
 * The part of a request a check reads: its user, and the Payload instance whose
 * plugin options hold the permissions.
 */
export type Req = Pick<PayloadRequest, 'payload' | 'user'>

/** The name of a permission in the plugin's `access` option. */
type PermissionName = keyof ReservationAccess

/** The name of a permission answered by location. */
type LocationPermissionName = (typeof RESERVATION_LOCATION_PERMISSIONS)[number]

const isLocationPermission = (
  name: PermissionName,
): name is LocationPermissionName =>
  (RESERVATION_LOCATION_PERMISSIONS as readonly string[]).includes(name)

/**
 * Returns where the request's user holds the permission: `true` everywhere,
 * else the locations' ids. Throws on a promise, a `Where`, or a list from a
 * permission not answered by location, since each would read as yes.
 */
export const getPermissionScope = (
  req: Req,
  name: PermissionName,
): string[] | true => {
  const answer: unknown = getReservationOptions(req.payload).access[name]({
    req,
  })
  if (!isLocationPermission(name))
    return requirePermissionAnswer('reservation', `\`${name}\``, answer) || []
  if (typeof answer === 'boolean') return answer || []
  if (Array.isArray(answer)) return answer.map(String)
  const got = answer instanceof Promise ? 'a promise' : typeof answer
  const allowed = 'true, false or a list of locations'
  throw new Error(
    `reservation: \`${name}\` must answer ${allowed} at once, not ${got}.`,
  )
}

/** Returns whether the request's user holds any of the permissions anywhere. */
const hasAnyPermission = (
  req: Req,
  ...permissions: PermissionName[]
): boolean =>
  permissions.some((name) => {
    const where = getPermissionScope(req, name)
    return where === true || where.length > 0
  })

/** Returns whether a permission answered by location holds at `location`. */
const hasPermissionAt = (
  req: Req,
  name: LocationPermissionName,
  location: unknown,
): boolean => {
  const where = getPermissionScope(req, name)
  if (where === true) return true
  const id = getId(location)
  return id !== undefined && where.includes(String(id))
}

/** Returns collection access granted to a holder of any of `permissions`. */
export const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Returns field access granted to a holder of any of `permissions`. */
export const canFieldLevel =
  (...permissions: PermissionName[]): FieldAccess =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Denies every request; the Local API still writes, as it overrides access. */
export const nobody: Access = () => false

/**
 * Returns whether the request's user may work the check-in desk at some event:
 * check guests in, take money, register a walk-in. {@link canCheckInGuestsAt}
 * answers for one event.
 */
export const canCheckInGuestsAnywhere = (req: Req): boolean =>
  hasAnyPermission(req, 'checkInGuestsAt')

/**
 * Returns whether the request's user manages bookings: books past capacity with
 * a reason and acts outside the self-service windows.
 */
export const canManageBookings = (req: Req): boolean =>
  hasAnyPermission(req, 'manageBookings')

/** Returns whether the request's user may confirm a stay at any location. */
export const canConfirmStays = (req: Req): boolean =>
  hasAnyPermission(req, 'confirmStays')

/** Returns whether the request's user coordinates stays somewhere. */
export const canCoordinateStaysAnywhere = (req: Req): boolean =>
  hasAnyPermission(req, 'coordinateStaysAt')

/** Returns whether the request's user coordinates stays at `location`. */
export const canCoordinateStaysAt = (req: Req, location: unknown): boolean =>
  hasPermissionAt(req, 'coordinateStaysAt', location)

/** Returns whether the request's user coordinates events somewhere. */
export const canCoordinateEventsAnywhere = (req: Req): boolean =>
  hasAnyPermission(req, 'coordinateEventsAt')

/** Returns the id of the event's location, read with `overrideAccess`. */
export const getEventLocation = async (
  req: Req,
  event: unknown,
): Promise<string | undefined> => {
  const eventId = getId(event)
  if (eventId === undefined) return undefined
  const read = (await req.payload
    .findByID({
      collection: EVENTS_SLUG,
      depth: 0,
      id: eventId,
      overrideAccess: true,
      req,
      select: { location: true },
    })
    .catch(() => null)) as null | { location?: unknown }
  return getIds([read?.location])[0]
}

const getIds = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [])
    .map((entry) => String(getId(entry) ?? ''))
    .filter(Boolean)

/**
 * Returns the ids of the staff an event names for its check-in desk
 * (`checkInStaff`), read with `overrideAccess` in the transaction of `req`.
 */
const getCheckInStaff = async (
  payload: Payload,
  event: unknown,
  req?: Req,
): Promise<string[]> => {
  const eventId = getId(event)
  if (eventId === undefined) return []
  const read = (await payload
    .findByID({
      collection: EVENTS_SLUG,
      depth: 0,
      id: eventId,
      overrideAccess: true,
      req,
      select: { checkInStaff: true },
    })
    .catch(() => null)) as null | { checkInStaff?: unknown }
  return getIds(read?.checkInStaff)
}

/**
 * Returns whether the request's user may check guests in at this event: whoever
 * manages bookings at every event, an event coordinator at their locations'
 * events, and a holder of `checkInGuestsAt` at the events of the locations
 * their grant names, narrowed to the event's `checkInStaff` when it names
 * anyone.
 */
export const canCheckInGuestsAt = async (
  req: Req,
  event: unknown,
): Promise<boolean> => {
  if (hasAnyPermission(req, 'manageBookings')) return true
  if (!req.user) return false
  if (await canCoordinateEventsAt(req, event)) return true
  const where = getPermissionScope(req, 'checkInGuestsAt')
  if (where !== true) {
    if (where.length === 0) return false
    const location = await getEventLocation(req, event)
    if (location === undefined || !where.includes(location)) return false
  }
  const named = await getCheckInStaff(req.payload, event, req)
  return named.length === 0 || named.includes(String(req.user.id))
}

/** Returns whether `coordinateEventsAt` holds at the event's location. */
const canCoordinateEventsAt = async (
  req: Req,
  event: unknown,
): Promise<boolean> => {
  if (!req.user) return false
  const where = getPermissionScope(req, 'coordinateEventsAt')
  if (where === true) return true
  if (where.length === 0) return false
  const location = await getEventLocation(req, event)
  return location !== undefined && where.includes(location)
}

/**
 * Returns whether the request's user may confirm a registration at this event
 * past capacity, approve a waitlisted one or vouch for one: whoever manages
 * bookings, and the event coordinators of its location.
 */
export const canOverrideCapacityAt = async (
  req: Req,
  event: unknown,
): Promise<boolean> =>
  hasAnyPermission(req, 'manageBookings') || canCoordinateEventsAt(req, event)

/**
 * Returns whether the request's user stays without charge: every stay they
 * request is free.
 */
export const canStayWithoutCharge = (req: Req): boolean =>
  hasAnyPermission(req, 'stayWithoutCharge')

/**
 * Allows reading and changing stays: every one for whoever manages bookings,
 * also those at their grant's locations for a stay coordinator, and its own for
 * an account.
 *
 * A guest linked in the party is not let in: a query may filter on any field
 * that has no read access of its own, so they could learn about the fields
 * their view leaves out. They read their view through `GET
 * /api/reservations/linked`.
 */
export const canAccessStays: Access = ({ req }) => {
  const { user } = req
  if (!user) return false
  if (hasAnyPermission(req, 'manageBookings')) return true
  const own: Where = { customer: { equals: user.id } }
  const where = getPermissionScope(req, 'coordinateStaysAt')
  if (where === true) return true
  if (where.length === 0) return own
  return { or: [own, { 'resource.location': { in: where } }] }
}

/**
 * Allows creating a stay through the collection to whoever manages bookings and
 * to a stay coordinator booking a hosted guest. A member's request goes through
 * `/api/reservations/request`, which quotes the price, checks and stores it.
 */
export const canCreateStay: Access = can('manageBookings', 'coordinateStaysAt')

/**
 * Field access to a booking's payment entries, staff notes, booker and waiver
 * witness: for whoever manages bookings and for an event or stay coordinator,
 * whose collection access keeps them to their locations' bookings.
 */
export const canReadBookingInternals = canFieldLevel(
  'manageBookings',
  'coordinateEventsAt',
  'coordinateStaysAt',
)

/**
 * Allows setting a stay's room and stay type: to whoever manages bookings, or
 * to a stay coordinator only where both the stay's room and the one it is given
 * are at their locations.
 */
export const canAllocateStay: FieldAccess = async ({ data, doc, req }) => {
  if (hasAnyPermission(req, 'manageBookings')) return true
  const where = getPermissionScope(req, 'coordinateStaysAt')
  if (where === true) return true
  if (where.length === 0) return false
  const rooms = new Set(
    [getId(doc?.resource), getId(data?.resource)].filter(
      (id) => id !== undefined,
    ),
  )
  for (const room of rooms) {
    const read = (await req.payload
      .findByID({
        collection: STAY_ROOMS_SLUG,
        depth: 0,
        id: room,
        overrideAccess: true,
        req,
        select: { location: true },
      })
      .catch(() => null)) as null | { location?: unknown }
    const location = getId(read?.location)
    if (location === undefined || !where.includes(String(location))) {
      return false
    }
  }
  return true
}

/**
 * Field access for whoever manages bookings, never the booking's owner: guards
 * a booking's money.
 */
export const canManageBookingsField = canFieldLevel('manageBookings')

/**
 * Returns whether the request's user acts on a booking as staff, outside the
 * self-service windows and the member's fields: whoever manages bookings, and a
 * stay coordinator on a booking not their own. Collection access has already
 * kept a coordinator to their locations.
 */
export const canActOnBooking = (
  req: Req,
  booking: { customer?: unknown } | null | undefined,
): boolean => {
  if (hasAnyPermission(req, 'manageBookings')) return true
  if (!hasAnyPermission(req, 'coordinateStaysAt')) return false
  const owner = getId(booking?.customer)
  const id = (req.user as { id?: unknown } | null)?.id
  return owner == null || String(owner) !== String(id)
}

/**
 * Allows reading events: published ones for everyone, drafts too for whoever
 * manages events or bookings or checks guests in.
 */
export const canReadEvents: Access = ({ req }) =>
  hasAnyPermission(req, 'manageEvents', 'manageBookings', 'checkInGuestsAt')
    ? true
    : buildPublishedWhere(req.payload, EVENTS_SLUG, req.locale)

/**
 * Returns the registrations' access: the owner (`ownerField`) and whoever
 * manages bookings read and change one, and only the latter creates or deletes
 * one through the collection. An event coordinator also reads those at the
 * events of their grant's locations, and acts on them through the approve and
 * vouch endpoints.
 *
 * A member registers through `/api/registrations/request`. A guest linked in
 * the party is not let in, as for a stay ({@link canAccessStays}); they read
 * their view through `GET /api/registrations/linked`.
 */
export const createRegistrationAccess = (
  ownerField: string,
): NonNullable<CollectionConfig['access']> => {
  const canUpdateRegistrations: Access = ({ req }) => {
    const { user } = req
    if (!user) return false
    if (hasAnyPermission(req, 'manageBookings')) return true
    return { [ownerField]: { equals: user.id } }
  }
  const canRead: Access = (args) => {
    const own = canUpdateRegistrations(args)
    const { req } = args
    if (own === true || !req.user) return own
    const where = getPermissionScope(req, 'coordinateEventsAt')
    if (where === true) return true
    if (where.length === 0) return own
    return { or: [own as Where, { 'event.location': { in: where } }] }
  }
  return {
    create: can('manageBookings'),
    delete: can('manageBookings'),
    read: canRead,
    update: canUpdateRegistrations,
  }
}

/**
 * Returns the access of the rooms, stay types and schedules a stay points at:
 * read by holders of `read` or `manage`, changed by holders of `manage`.
 */
export const createStaySetupAccess = (
  manage: PermissionName,
  read: readonly PermissionName[],
): NonNullable<CollectionConfig['access']> => ({
  create: can(manage),
  delete: can(manage),
  read: can(...read, manage),
  update: can(manage),
})
