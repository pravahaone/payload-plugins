import type { Endpoint } from 'payload'

import { idOf } from '@pravahaone/shared'
import { refuse, requireUser } from '@pravahaone/shared/payload'

import { locationOfEvent } from '../access/predicates'
import { sendNotRightEmails } from '../email/linked-guest'
import { bookerName } from '../hooks/linked-guest-view'
import { staffToTell } from '../server/staff-to-tell'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

type Booking = {
  customer?: unknown
  endTime?: null | string
  event?: unknown
  id: number | string
  location?: unknown
  party?: null | { account?: unknown; name?: null | string }[]
  sessions?: null | { endTime: string; startTime: string }[]
  startTime?: null | string
}

/**
 * `POST /api/{registrations,reservations}/:id/not-right`: a guest a booking's
 * party links to says it is not right. Staff who look after the booking's
 * place are told by email (`notify`), once a day per person and booking,
 * and nothing on the booking changes: staff correct the row or remove the
 * link. Anyone else is answered as though the booking did not exist.
 */
const notRightEndpoint = (
  collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
): Endpoint => ({
  method: 'post',
  path: '/:id/not-right',
  handler: async (req) => {
    const user = requireUser(req, 'reservation.refusals.signInRequired')
    const id = req.routeParams?.id as string | undefined
    const booking = (
      id
        ? await req.payload
            .findByID({ collection, depth: 0, id, overrideAccess: true, req })
            .catch(() => null)
        : null
    ) as Booking | null
    const row = booking?.party?.find(
      (each) => String(idOf(each.account)) === String(user.id),
    )
    if (
      !booking ||
      !row ||
      String(idOf(booking.customer)) === String(user.id)
    ) {
      throw refuse(
        404,
        'reservation.refusals.bookingNotFound',
        'Booking not found.',
      )
    }
    // Staff are told once a day per person and booking; a repeat is
    // answered the same and tells no one again.
    const waitKey = `reservation:not-right:${collection}:${booking.id}:${user.id}`
    const last = await req.payload.kv.get<{ at: number }>(waitKey)
    if (last && Date.now() - last.at < ONE_DAY_MS) {
      return Response.json({ reported: true })
    }
    await req.payload.kv.set(waitKey, { at: Date.now() })
    const recipients = await staffToTell({
      about: collection === REGISTRATIONS_SLUG ? 'bookings' : 'stays',
      locationId:
        collection === REGISTRATIONS_SLUG
          ? await locationOfEvent(req, booking.event)
          : idOf(booking.location),
      req,
    })
    await sendNotRightEmails({
      booker: await bookerName(req, collection, booking.id),
      booking,
      collection,
      guest: row.name || (user as { email?: string }).email || '',
      payload: req.payload,
      recipients,
      req,
    })
    return Response.json({ reported: true })
  },
})

export const notRightRegistrationEndpoint = notRightEndpoint(REGISTRATIONS_SLUG)
export const notRightStayEndpoint = notRightEndpoint(RESERVATIONS_SLUG)
