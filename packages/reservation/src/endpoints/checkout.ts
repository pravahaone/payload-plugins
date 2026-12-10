import { APIError, type Endpoint } from 'payload'

import { idOf } from '@pravahaone/shared'
import { readJsonBody, refuse, requireUser } from '@pravahaone/shared/payload'

import { manageBookings } from '../access/predicates'
import { defaultLocaleOf, isSiteLocale } from '../locales'
import { reservationOptions } from '../options'
import { createBookingCheckout } from '../server/checkout'
import { valueOfStay } from '../server/stay-value'
import { computeTicketCode, verifyTicketLinkKey } from '../server/ticket-code'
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
      : defaultLocaleOf(req.payload)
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
      throw refuse(
        404,
        'reservation.refusals.bookingNotFound',
        'Booking not found.',
      )
    const ownerId =
      typeof booking.customer === 'object' && booking.customer
        ? booking.customer.id
        : booking.customer
    // A visitor's registration is opened for payment by its ticket's link,
    // which only its address was sent, and still is once an account has
    // claimed it: the key proves the mail was received. Its owner, signed in, pays as the account.
    const ownedByCaller =
      Boolean(ownerId) && String(ownerId) === String(req.user?.id)
    const visitor =
      !ownedByCaller &&
      collection === REGISTRATIONS_SLUG &&
      typeof body?.key === 'string' &&
      verifyTicketLinkKey(
        req.payload.secret,
        computeTicketCode(req.payload.secret, booking.id),
        body.key,
      )
    const user = visitor
      ? null
      : requireUser(req, 'reservation.refusals.signInRequired')
    if (!ownerId && !visitor) {
      // server-string: a record staff must repair; the page shows its own failure sentence
      throw new APIError('This booking has no owner.', 400)
    }
    if (user && String(ownerId) !== String(user.id) && !manageBookings(req)) {
      throw refuse(
        403,
        'reservation.refusals.notYourBooking',
        'Not your booking.',
      )
    }
    if (collection === RESERVATIONS_SLUG && booking.status !== 'confirmed') {
      throw refuse(
        400,
        'reservation.refusals.stayPaidOnceConfirmed',
        'A stay is paid once a coordinator has confirmed it.',
      )
    }
    if (collection === REGISTRATIONS_SLUG && booking.status !== 'confirmed') {
      throw refuse(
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
              collection: reservationOptions(req.payload).slugs.users,
              id: ownerId,
              depth: 0,
              overrideAccess: true,
            })
    ) as null | User
    let title = 'Stay'
    if (collection === REGISTRATIONS_SLUG && 'event' in booking) {
      const eventId = idOf(booking.event)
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
      giftForValue:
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
