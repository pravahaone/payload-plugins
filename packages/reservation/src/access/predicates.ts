import type {
  Access,
  CollectionConfig,
  FieldAccess,
  Payload,
  PayloadRequest,
  Where,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { answered, publishedWhere } from '@pravahaone/shared/payload'

import { reservationOptions, type ReservationAccess } from '../options'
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

const byLocation = (name: PermissionName): name is LocationPermissionName =>
  (RESERVATION_LOCATION_PERMISSIONS as readonly string[]).includes(name)

/**
 * Returns where the request's user holds the permission: `true` everywhere,
 * else the locations' ids. Throws on a promise, a `Where`, or a list from a
 * permission not answered by location, since each would read as yes.
 */
const whereHolds = (req: Req, name: PermissionName): string[] | true => {
  const answer: unknown = reservationOptions(req.payload).access[name]({ req })
  if (!byLocation(name))
    return answered('reservation', `\`${name}\``, answer) || []
  if (typeof answer === 'boolean') return answer || []
  if (Array.isArray(answer)) return answer.map(String)
  const got = answer instanceof Promise ? 'a promise' : typeof answer
  const allowed = 'true, false or a list of locations'
  throw new Error(
    `reservation: \`${name}\` must answer ${allowed} at once, not ${got}.`,
  )
}

/** Whether the request's person holds any of the permissions, anywhere. */
const hasAnyPermission = (
  req: Req,
  ...permissions: PermissionName[]
): boolean =>
  permissions.some((name) => {
    const where = whereHolds(req, name)
    return where === true || where.length > 0
  })

/** Where the request's person holds a permission answered by location. */
export const locationsWhere = (
  req: Req,
  name: LocationPermissionName,
): string[] | true => whereHolds(req, name)

/** Whether a permission answered by location holds at `location`. */
const holdsAt = (
  req: Req,
  name: LocationPermissionName,
  location: unknown,
): boolean => {
  const where = whereHolds(req, name)
  if (where === true) return true
  const id = idOf(location)
  return id !== undefined && where.includes(String(id))
}

/** Collection access by any of the permissions. */
export const can =
  (...permissions: PermissionName[]): Access =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Field access by any of the permissions. */
export const canFieldLevel =
  (...permissions: PermissionName[]): FieldAccess =>
  ({ req }) =>
    hasAnyPermission(req, ...permissions)

/** Nobody, the Local API's own writes aside. */
export const nobody: Access = () => false

/**
 * The day-of acts, somewhere: check in, take money at the desk, register a
 * walk-in; at which events is `checkInGuestsAt`'s. Callers ask these
 * capability checks and never a role.
 */
export const checkInGuestsAnywhere = (req: Req): boolean =>
  hasAnyPermission(req, 'checkInGuestsAt')

/** The acts against the rules: over capacity with a reason, outside the self-service windows. */
export const manageBookings = (req: Req): boolean =>
  hasAnyPermission(req, 'manageBookings')

/** Whether the request's user may confirm a stay wherever it is. */
export const confirmStays = (req: Req): boolean =>
  hasAnyPermission(req, 'confirmStays')

/** Whether the request's user coordinates stays somewhere. */
export const coordinateStaysAnywhere = (req: Req): boolean =>
  hasAnyPermission(req, 'coordinateStaysAt')

/** Whether the request's user coordinates stays at `location`. */
export const coordinateStaysAt = (req: Req, location: unknown): boolean =>
  holdsAt(req, 'coordinateStaysAt', location)

/** Whether the request's user coordinates events somewhere. */
export const coordinateEventsAnywhere = (req: Req): boolean =>
  hasAnyPermission(req, 'coordinateEventsAt')

/** The location an event is at, read past access. */
export const locationOfEvent = async (
  req: Req,
  event: unknown,
): Promise<string | undefined> => {
  const eventId = idOf(event)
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
  return idsOf([read?.location])[0]
}

const idsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [])
    .map((entry) => String(idOf(entry) ?? ''))
    .filter(Boolean)

/** Who an event names to work its desk (`checkInStaff`), read past access in the `req`'s transaction. */
const checkInStaffOf = async (
  payload: Payload,
  event: unknown,
  req?: Req,
): Promise<string[]> => {
  const eventId = idOf(event)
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
  return idsOf(read?.checkInStaff)
}

/**
 * Returns whether the request's user may check guests in at this event: whoever
 * manages bookings at every event, an event coordinator at their locations'
 * events, and a holder of `checkInGuestsAt` at the events of the locations
 * their grant names, narrowed to the event's `checkInStaff` when it names
 * anyone.
 */
export const checkInGuestsAt = async (
  req: Req,
  event: unknown,
): Promise<boolean> => {
  if (hasAnyPermission(req, 'manageBookings')) return true
  if (!req.user) return false
  if (await coordinateEventsAt(req, event)) return true
  const where = whereHolds(req, 'checkInGuestsAt')
  if (where !== true) {
    if (where.length === 0) return false
    const location = await locationOfEvent(req, event)
    if (location === undefined || !where.includes(location)) return false
  }
  const named = await checkInStaffOf(req.payload, event, req)
  return named.length === 0 || named.includes(String(req.user.id))
}

/** Returns whether `coordinateEventsAt` holds at the event's location. */
const coordinateEventsAt = async (
  req: Req,
  event: unknown,
): Promise<boolean> => {
  if (!req.user) return false
  const where = whereHolds(req, 'coordinateEventsAt')
  if (where === true) return true
  if (where.length === 0) return false
  const location = await locationOfEvent(req, event)
  return location !== undefined && where.includes(location)
}

/**
 * Returns whether the request's user may confirm a registration at this event
 * past capacity, approve a waitlisted one or vouch for one: whoever manages
 * bookings, and the event coordinators of its location.
 */
export const overridesAt = async (req: Req, event: unknown): Promise<boolean> =>
  hasAnyPermission(req, 'manageBookings') || coordinateEventsAt(req, event)

/** Whether the request's user stays without charge: every stay they request is free. */
export const stayWithoutCharge = (req: Req): boolean =>
  hasAnyPermission(req, 'stayWithoutCharge')

/**
 * A stay, to read or change: whoever looks after bookings sees every one, a
 * stay coordinator also those at their grant's locations, an account its
 * own.
 */
export const stayAccess: Access = ({ req }) => {
  const { user } = req
  if (!user) return false
  if (hasAnyPermission(req, 'manageBookings')) return true
  const own: Where = { customer: { equals: user.id } }
  const where = whereHolds(req, 'coordinateStaysAt')
  if (where === true) return true
  if (where.length === 0) return own
  return { or: [own, { 'resource.location': { in: where } }] }
}

/** The bookings a person is a linked guest on: a party row names their account (`checkPartyLinks`). */
const linkedGuestOf = (user: { id: number | string }): Where => ({
  'party.account': { equals: user.id },
})

/**
 * A stay, to read: as `stayAccess`, and also one whose party links to the
 * reader's account, which they read as `linkedGuestView` leaves it.
 */
export const stayReadAccess: Access = (args) => {
  const access = stayAccess(args)
  const { user } = args.req
  if (access === true || !user) return access
  return access === false
    ? linkedGuestOf(user)
    : { or: [access as Where, linkedGuestOf(user)] }
}

/**
 * A stay is created through the collection only by whoever looks after
 * bookings or a coordinator booking a hosted guest; a member's request goes
 * through `/api/reservations/request`, which quotes, checks and freezes.
 */
export const makesStay: Access = can('manageBookings', 'coordinateStaysAt')

/**
 * Field level: a booking's ledger, staff's notes, booker and waiver witness,
 * for whoever looks after bookings and a coordinator of either kind, whose
 * collection access keeps them to their locations' bookings.
 */
export const readsBookingInternals = canFieldLevel(
  'manageBookings',
  'coordinateEventsAt',
  'coordinateStaysAt',
)

/**
 * Field level: a stay's room and stay type, set by whoever looks after
 * bookings, or by a stay coordinator only where both the stay's room and
 * the one it is given are at their locations.
 */
export const allocatesStay: FieldAccess = async ({ data, doc, req }) => {
  if (hasAnyPermission(req, 'manageBookings')) return true
  const where = whereHolds(req, 'coordinateStaysAt')
  if (where === true) return true
  if (where.length === 0) return false
  const rooms = new Set(
    [idOf(doc?.resource), idOf(data?.resource)].filter(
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
    const location = idOf(read?.location)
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
export const manageBookingsFieldLevel = canFieldLevel('manageBookings')

/**
 * Whether the request's user acts on a booking as staff, outside the
 * self-service windows and member fields: a coordinator does on a stay not
 * their own, collection access having kept them to their locations.
 */
export const looksAfterBooking = (
  req: Req,
  booking: { customer?: unknown } | null | undefined,
): boolean => {
  if (hasAnyPermission(req, 'manageBookings')) return true
  if (!hasAnyPermission(req, 'coordinateStaysAt')) return false
  const owner = idOf(booking?.customer)
  const id = (req.user as { id?: unknown } | null)?.id
  return owner == null || String(owner) !== String(id)
}

/** An event, for reading: published for everyone, drafts for whoever works on events. */
export const eventReadAccess: Access = ({ req }) =>
  hasAnyPermission(req, 'manageEvents', 'manageBookings', 'checkInGuestsAt')
    ? true
    : publishedWhere(req.payload, EVENTS_SLUG, req.locale)

/**
 * A registration: its owner and whoever looks after bookings read and change
 * it, a guest its party links to reads it, and only the latter creates or removes one through the collection. An
 * event coordinator also reads those at the events of their grant's
 * locations, and acts on them through the approve and vouch endpoints. A member
 * registers through `/api/registrations/request`; the desk reads through its own
 * pages.
 */
export const registrationAccess = (
  ownerField: string,
): NonNullable<CollectionConfig['access']> => {
  const ownerOr: Access = ({ req }) => {
    const { user } = req
    if (!user) return false
    if (hasAnyPermission(req, 'manageBookings')) return true
    return { [ownerField]: { equals: user.id } }
  }
  // A linked guest reads the registration too, as `linkedGuestView` leaves it.
  const read: Access = (args) => {
    const own = ownerOr(args)
    const { req } = args
    if (own === true || !req.user) return own
    const where = whereHolds(req, 'coordinateEventsAt')
    if (where === true) return true
    const linked = linkedGuestOf(req.user)
    if (where.length === 0) return { or: [own as Where, linked] }
    return {
      or: [own as Where, linked, { 'event.location': { in: where } }],
    }
  }
  return {
    create: can('manageBookings'),
    delete: can('manageBookings'),
    read,
    update: ownerOr,
  }
}

/**
 * The rooms, stay types and schedules a stay points at: read by whoever works
 * with stays, changed by whoever sets them up.
 */
export const staySetupAccess = (
  manage: PermissionName,
  read: readonly PermissionName[],
): NonNullable<CollectionConfig['access']> => ({
  create: can(manage),
  delete: can(manage),
  read: can(...read, manage),
  update: can(manage),
})
