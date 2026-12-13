import type { CollectionAfterChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { looksAfterBooking } from '../access/predicates'
import { sendLinkedGuestEmail } from '../email/linked-guest'
import { bookerName } from '../server/linked-view'
import { REGISTRATIONS_SLUG, type RESERVATIONS_SLUG } from '../slugs'

type Row = { account?: unknown }
type Booking = {
  customer?: unknown
  endTime?: null | string
  event?: unknown
  id: number | string
  location?: unknown
  party?: null | Row[]
  registration?: unknown
  sessions?: null | { endTime: string; startTime: string }[]
  startTime?: null | string
  status?: null | string
}

const linksOf = (rows: unknown): Set<string> =>
  new Set(
    (Array.isArray(rows) ? (rows as Row[]) : []).flatMap((row) => {
      const id = idOf(row?.account)
      return id === undefined || id === null ? [] : [String(id)]
    }),
  )

/**
 * Returns the hook that emails a person once when a party member is newly
 * linked to their account, saying who added them (`sendLinkedGuestEmail`). Sent
 * when the member who made the booking, or staff, adds the link; not for a
 * cancelled booking, a stay booked with a registration (the registration's
 * email covers it), or the plugin's own writes, such as an account merge moving
 * a link. A failed email is logged and never undoes the change.
 */
export const tellLinkedGuests =
  (
    collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
  ): CollectionAfterChangeHook<Booking> =>
  async ({ doc, previousDoc, req }) => {
    if (!req.user || doc.status === 'cancelled' || idOf(doc.registration))
      return doc
    const customer = idOf(doc.customer)
    const booker =
      customer !== undefined &&
      customer !== null &&
      String(customer) === String(req.user.id)
    if (!booker && !looksAfterBooking(req, doc)) return doc
    const before = linksOf(previousDoc?.party)
    const added = [...linksOf(doc.party)].filter((id) => !before.has(id))
    if (added.length === 0) return doc
    const name = await bookerName(req, collection, doc.id)
    for (const account of added) {
      try {
        await sendLinkedGuestEmail({
          account,
          booker: name,
          booking: doc,
          collection,
          payload: req.payload,
          req,
        })
      } catch (error) {
        req.payload.logger.error({
          bookingId: String(doc.id),
          err: error,
          msg: `reservation: failed to tell a linked guest of a ${collection === REGISTRATIONS_SLUG ? 'registration' : 'stay'}`,
        })
      }
    }
    return doc
  }
