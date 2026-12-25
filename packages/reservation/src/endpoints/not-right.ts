import { APIError, type Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  getTransactionKv,
  lockRow,
  createRefusalError,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import { getEventLocation } from '../access/predicates'
import { sendNotRightEmails } from '../email/linked-guest'
import type { SessionDays } from '../lib/session-days'
import { getStaffRecipients } from '../server/get-staff-recipients'
import { getBookerName } from '../server/linked-view'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the refusal anyone but the linked guest gets, as though there were no
 * booking.
 */
const createBookingNotFoundError = () =>
  createRefusalError(
    404,
    'reservation.refusals.bookingNotFound',
    'Booking not found.',
  )

type Booking = {
  customer?: unknown
  endTime?: null | string
  event?: unknown
  id: number | string
  location?: unknown
  party?: null | { account?: unknown; name?: null | string }[]
  sessions?: null | (SessionDays & { endTime: string; startTime: string })[]
  startTime?: null | string
}

/**
 * Returns the `POST /api/{registrations,reservations}/:id/not-right` endpoint,
 * where a guest linked in a booking's party says it is not right. Staff of the
 * booking's location are told by email (`notify`), once a day per person and
 * booking. Nothing on the booking changes but the `updatedAt` its row lock
 * writes. Anyone else is answered as though the booking did not exist.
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
      (each) => String(getId(each.account)) === String(user.id),
    )
    if (
      !booking ||
      !row ||
      String(getId(booking.customer)) === String(user.id)
    ) {
      throw createBookingNotFoundError()
    }
    // The key-value store has only get and set, so the last report is read
    // and written under a lock on the booking, and only the first of two
    // reports made at once tells staff.
    const waitKey = `reservation:not-right:${collection}:${booking.id}:${user.id}`
    const due = await withTransaction(req, async () => {
      await lockRow(req, { collection, id: booking.id }).catch(
        (error: unknown) => {
          throw error instanceof APIError && error.status === 404
            ? createBookingNotFoundError()
            : error
        },
      )
      const kv = getTransactionKv(req)
      const last = await kv.get<{ at: number }>(waitKey)
      if (last && Date.now() - last.at < ONE_DAY_MS) return false
      await kv.set(waitKey, { at: Date.now() })
      return true
    })
    if (!due) return Response.json({ reported: true })
    const recipients = await getStaffRecipients({
      about: collection === REGISTRATIONS_SLUG ? 'bookings' : 'stays',
      locationId:
        collection === REGISTRATIONS_SLUG
          ? await getEventLocation(req, booking.event)
          : getId(booking.location),
      req,
    })
    await sendNotRightEmails({
      booker: await getBookerName(req, collection, booking.id),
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
