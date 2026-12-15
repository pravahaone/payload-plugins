import { APIError } from 'payload'
import type {
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
  PayloadRequest,
} from 'payload'

import { getId, normalizeEmail } from '@pravahaone/shared'

import {
  canManageBookings,
  canCoordinateStaysAnywhere,
  canCoordinateStaysAt,
  canCheckInGuestsAnywhere,
  canCheckInGuestsAt,
} from '../access/predicates'
import { STAY_ROOMS_SLUG } from '../slugs'
import type { Reservation, Registration, StayRoom } from '../types'

// server-strings: staff — only staff book a hosted guest; a member's booking
// always names the member

/** A hosted guest's postal address, the parts that name a place. */
type Address = Partial<
  Record<(typeof ADDRESS_PARTS)[number] | 'country', null | string>
>

type Guest = {
  address?: Address | null
  email?: null | string
  honorific?: null | string
  name?: null | string
  notes?: null | string
  phone?: null | string
}

/**
 * The parts of an address that name a place; the country alone is a default and
 * names none.
 */
const ADDRESS_PARTS = [
  'streetAddress',
  'extendedAddress',
  'dependentLocality',
  'locality',
  'region',
  'postalCode',
] as const

/** An address with every part cleared. */
export const NO_ADDRESS = {
  country: null,
  dependentLocality: null,
  extendedAddress: null,
  locality: null,
  postalCode: null,
  region: null,
  streetAddress: null,
} satisfies Address

/**
 * Returns whether two guest groups name the same person, field by field, an
 * empty field as none: the admin panel sends the group back with `''` where it
 * stored null, and drops what it stored as undefined.
 */
const sameGuest = (a: unknown, b: unknown): boolean => {
  const [one, other] = [a, b] as (Guest | null | undefined)[]
  return (
    (['email', 'honorific', 'name', 'notes', 'phone'] as const).every(
      (row) => (one?.[row] || null) === (other?.[row] || null),
    ) &&
    ADDRESS_PARTS.every(
      (part) =>
        (one?.address?.[part] || null) === (other?.address?.[part] || null),
    )
  )
}

/** A guest group with every field cleared, for a booking with an account. */
const NO_GUEST: Guest = {
  address: NO_ADDRESS,
  email: null,
  honorific: null,
  name: null,
  notes: null,
  phone: null,
}

/** Returns whether a guest group names anyone. */
const hasGuest = (guest: null | Guest | undefined): boolean =>
  Boolean(guest?.name || guest?.email || guest?.phone)

/**
 * Sets `bookedBy` once, on create, to the acting user. A value already present
 * came from the plugin's own write with `overrideAccess` (a hosted
 * registration's bed); field access drops one a request sends.
 */
export const setBookedBy: CollectionBeforeValidateHook<
  Reservation | Registration
> = ({ data, operation, req }) => {
  if (operation !== 'create' || !data || data.bookedBy || !req.user) return data
  return { ...data, bookedBy: req.user.id }
}

/**
 * Returns whether the request's user may book for someone with no account:
 * whoever manages bookings, anywhere; check-in staff, for a registration at an
 * event whose desk they work (a walk-in); and a stay coordinator, for a stay in
 * a room at one of their locations.
 */
const canBookHostedGuest = async (
  req: PayloadRequest,
  booking: { event?: unknown; resource?: unknown },
): Promise<boolean> => {
  if (canManageBookings(req)) return true
  if (booking.event) {
    return (
      canCheckInGuestsAnywhere(req) && canCheckInGuestsAt(req, booking.event)
    )
  }
  if (!canCoordinateStaysAnywhere(req)) return false
  const roomId = getId(booking.resource)
  if (!roomId) return false
  const room = await req.payload
    .findByID({
      collection: STAY_ROOMS_SLUG,
      depth: 0,
      id: roomId,
      overrideAccess: true,
      req,
    })
    .catch(() => null)
  return canCoordinateStaysAt(req, (room as null | StayRoom)?.location)
}

/**
 * Ensures a booking has one occupant: the member (`customer`) or the hosted
 * guest (`guest`), never both and never neither; `canBookHostedGuest` decides
 * who may book a hosted guest. A booking that gains an account where a guest
 * was (set by staff in this write, or by an account that claimed the guest's
 * address) has its guest fields cleared, since the account is the person now; a
 * write that sets a different guest beside an account is refused. The guest's
 * email is stored lowercase, so a verified account with the same address
 * matches it.
 */
export const ensureOneOccupant: CollectionBeforeValidateHook<
  Reservation | Registration
> = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  const guest = (data.guest ?? originalDoc?.guest) as null | Guest | undefined
  const customer = data.customer ?? originalDoc?.customer
  const attaching =
    Boolean(customer) &&
    hasGuest(originalDoc?.guest) &&
    (!('guest' in data) || sameGuest(data.guest, originalDoc?.guest))

  if (attaching) {
    return { ...data, guest: NO_GUEST }
  }
  if (
    hasGuest(data.guest) &&
    req.user &&
    !(await canBookHostedGuest(req, { ...originalDoc, ...data }))
  ) {
    throw new APIError('Only staff may host a guest.', 403)
  }
  if (operation === 'create' && !customer && !hasGuest(guest)) {
    throw new APIError(
      'A booking needs an occupant: a member, or a hosted guest with a name.',
      400,
    )
  }
  if (customer && hasGuest(guest) && !attaching) {
    throw new APIError(
      'A booking has one occupant: a member or a hosted guest, not both.',
      400,
    )
  }
  if (data.guest && typeof (data.guest as Guest).email === 'string') {
    return {
      ...data,
      guest: {
        ...(data.guest as Guest),
        email: normalizeEmail((data.guest as Guest).email!),
      },
    }
  }
  return data
}

/**
 * Sets `waiverAcceptedBy` to the acting user when the waiver flag turns on, so
 * a hosted stay records the staff member who accepted it on the guest's behalf.
 */
export const setWaiverAcceptedBy: CollectionBeforeChangeHook<Reservation> = ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || Boolean(originalDoc?.waiverAccepted) || !data.waiverAccepted) {
    return data
  }
  return { ...data, waiverAcceptedBy: req.user?.id ?? null }
}
