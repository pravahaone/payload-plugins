import { APIError, type Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  readJsonBody,
  createRefusalError,
  requireUser,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { canManageBookings } from '../access/predicates'
import { getReservationOptions } from '../options'
import { createBookingCheckout } from '../server/checkout'
import { valueOfStay } from '../server/stay-value'
import { verifyRegistrationLinkKey } from '../server/ticket-code'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Reservation, Registration, User } from '../types'

/**
 * Returns the `POST /api/{registrations,reservations}/:id/checkout` endpoint,
 * where the booking's owner, or staff on their behalf, open the Stripe checkout
 * for what is due on a confirmed booking. A visitor's registration is opened
 * with its ticket's link key (`key`). Answers `{ url }`.
 */
const checkoutEndpoint = (
  collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
): Endpoint => ({
  method: 'post',
  path: '/:id/checkout',
  handler: async (req) => {
    const id = req.routeParams?.id as string | undefined
    // server-string: a request no page sends
    if (!id) throw new APIError('Missing booking id.', 400)
    const body = await readJsonBody<{
      key?: unknown
      locale?: unknown
    }>(req)
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : getDefaultLocale(req.payload)
    // Signed out and with no ticket's key, nothing is read.
    if (typeof body?.key !== 'string') {
      requireUser(req, 'reservation.refusals.signInRequired')
    }

    const booking = (await req.payload
      .findByID({
        collection,
        id: String(id),
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)) as null | Reservation | Registration
    if (!booking)
      throw createRefusalError(
        404,
        'reservation.refusals.bookingNotFound',
        'Booking not found.',
      )
    const ownerId = getId(booking.customer)
    // The ticket's link key proves its email was received, so it opens a
    // visitor's registration for payment, also after an account claimed it.
    const ownedByCaller =
      Boolean(ownerId) && String(ownerId) === String(req.user?.id)
    const visitor =
      !ownedByCaller &&
      collection === REGISTRATIONS_SLUG &&
      typeof body?.key === 'string' &&
      verifyRegistrationLinkKey(req.payload, booking.id, body.key)
    const user = visitor
      ? null
      : requireUser(req, 'reservation.refusals.signInRequired')
    if (!ownerId && !visitor) {
      // server-string: a record staff must repair; the page shows its own text
      throw new APIError('This booking has no owner.', 400)
    }
    if (
      user &&
      String(ownerId) !== String(user.id) &&
      !canManageBookings(req)
    ) {
      throw createRefusalError(
        403,
        'reservation.refusals.notYourBooking',
        'Not your booking.',
      )
    }
    if (collection === RESERVATIONS_SLUG && booking.status !== 'confirmed') {
      throw createRefusalError(
        400,
        'reservation.refusals.stayPaidOnceConfirmed',
        'A stay is paid once a coordinator has confirmed it.',
      )
    }
    if (collection === REGISTRATIONS_SLUG && booking.status !== 'confirmed') {
      throw createRefusalError(
        400,
        'reservation.refusals.registrationPaidOnceConfirmed',
        'A registration is paid once it is confirmed.',
      )
    }

    // A claimed registration paid by its key is paid as its account.
    const owner = (
      !ownerId
        ? null
        : String(ownerId) === String(user?.id)
          ? user
          : await req.payload.findByID({
              collection: getReservationOptions(req.payload).slugMap.users,
              id: ownerId,
              depth: 0,
              overrideAccess: true,
            })
    ) as null | User
    let title = 'Stay'
    if (collection === REGISTRATIONS_SLUG && 'event' in booking) {
      const eventId = getId(booking.event)
      const event = await req.payload
        .findByID({
          collection: EVENTS_SLUG,
          id: eventId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null)
      title = event?.title ?? 'Event registration'
    }

    const url = await createBookingCheckout({
      booking,
      collection,
      givenWithValue:
        collection === RESERVATIONS_SLUG
          ? await valueOfStay(req, booking as Reservation)
          : null,
      locale,
      req,
      title,
      user: owner,
    })
    // answer: the checkout's URL
    return Response.json({ url })
  },
})

export const registrationCheckoutEndpoint = checkoutEndpoint(REGISTRATIONS_SLUG)
export const reservationCheckoutEndpoint = checkoutEndpoint(RESERVATIONS_SLUG)
