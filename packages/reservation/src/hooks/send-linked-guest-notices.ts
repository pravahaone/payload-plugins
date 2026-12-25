import type { CollectionAfterChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { canActOnBooking } from '../access/predicates'
import { sendLinkedGuestEmail } from '../email/linked-guest'
import type { SessionDays } from '../lib/session-days'
import { getBookerName } from '../server/linked-view'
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
  sessions?: null | (SessionDays & { endTime: string; startTime: string })[]
  startTime?: null | string
  status?: null | string
}

const getLinks = (rows: unknown): Set<string> =>
  new Set(
    (Array.isArray(rows) ? (rows as Row[]) : []).flatMap((row) => {
      const id = getId(row?.account)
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
export const sendLinkedGuestNotices =
  (
    collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
  ): CollectionAfterChangeHook<Booking> =>
  async ({ doc, previousDoc, req }) => {
    if (!req.user || doc.status === 'cancelled' || getId(doc.registration))
      return doc
    const customer = getId(doc.customer)
    const booker =
      customer !== undefined &&
      customer !== null &&
      String(customer) === String(req.user.id)
    if (!booker && !canActOnBooking(req, doc)) return doc
    const before = getLinks(previousDoc?.party)
    const added = [...getLinks(doc.party)].filter((id) => !before.has(id))
    if (added.length === 0) return doc
    const name = await getBookerName(req, collection, doc.id)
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
        const bookingKind =
          collection === REGISTRATIONS_SLUG ? 'registration' : 'stay'
        req.payload.logger.error({
          bookingId: String(doc.id),
          err: error,
          msg: `reservation: failed to tell a linked guest of a ${bookingKind}`,
        })
      }
    }
    return doc
  }
