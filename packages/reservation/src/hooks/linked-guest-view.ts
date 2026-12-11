import type { CollectionAfterReadHook, PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'

import {
  coordinateStaysAt,
  manageBookings,
  overridesAt,
} from '../access/predicates'
import { REGISTRATIONS_SLUG, type RESERVATIONS_SLUG } from '../slugs'

type Row = { account?: unknown }
type Booking = {
  customer?: unknown
  event?: unknown
  id: number | string
  location?: unknown
  party?: null | Row[]
}

/** What a linked guest reads of a registration or a stay beside their own row. */
const SHOWN = [
  'id',
  'event',
  'location',
  'sessions',
  'startTime',
  'endTime',
  'status',
] as const

/** Who made the booking, by name: the member, or the guest staff booked it for. */
export const bookerName = async (
  req: PayloadRequest,
  collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
  id: number | string,
): Promise<string> => {
  const booking = (await req.payload.findByID({
    collection,
    depth: 1,
    id,
    overrideAccess: true,
    populate: { users: { familyName: true, givenName: true, name: true } },
    req,
    select: { customer: true, guest: true } as never,
  })) as {
    customer?: null | {
      familyName?: null | string
      givenName?: null | string
      name?: null | string
    }
    guest?: null | { name?: null | string }
  }
  const member = typeof booking.customer === 'object' ? booking.customer : null
  return (
    member?.name?.trim() ||
    [member?.givenName, member?.familyName].filter(Boolean).join(' ') ||
    booking.guest?.name?.trim() ||
    ''
  )
}

/**
 * A guest a booking's party links to reads it through the collection, and
 * is shown only the booking's event or place, its times and status, their
 * own row and who made it (`registeredBy`): not the rest of the party, the
 * money, the ticket or staff's fields. The member who made it and staff
 * read it whole; a read past access is left alone.
 */
export const linkedGuestView =
  (
    collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
  ): CollectionAfterReadHook<Booking> =>
  async ({ doc, overrideAccess, req }) => {
    if (overrideAccess || !req.user || !doc) return doc
    const me = String(req.user.id)
    if (String(idOf(doc.customer)) === me) return doc
    const own = (doc.party ?? []).filter(
      (row) => String(idOf(row.account)) === me,
    )
    if (own.length === 0) return doc
    const staff =
      collection === REGISTRATIONS_SLUG
        ? await overridesAt(req, doc.event)
        : manageBookings(req) || coordinateStaysAt(req, doc.location)
    if (staff) return doc
    return {
      ...Object.fromEntries(
        SHOWN.filter((key) => key in doc).map((key) => [
          key,
          (doc as Record<string, unknown>)[key],
        ]),
      ),
      party: own,
      registeredBy: await bookerName(req, collection, doc.id),
    } as unknown as Booking
  }
