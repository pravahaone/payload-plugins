import type { Endpoint } from 'payload'

import {
  defaultLocaleOf,
  isSiteLocale,
  requireUser,
} from '@pravahaone/shared/payload'

import { linkedBookingsOf } from '../server/linked-view'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

/**
 * `GET /api/{registrations,reservations}/linked`: the bookings other members made
 * with the signed-in person as a linked guest, as that person may see
 * them (`linkedBookingsOf`), in the language `?locale=` names. The
 * collections' own read leaves these bookings out, so a question about a
 * field the view hides gets no answer.
 */
const linkedEndpoint = (
  collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
): Endpoint => ({
  method: 'get',
  path: '/linked',
  handler: async (req) => {
    const user = requireUser(req, 'reservation.refusals.signInRequired')
    const locale = isSiteLocale(req.payload, req.query?.locale)
      ? req.query.locale
      : defaultLocaleOf(req.payload)
    const docs = await linkedBookingsOf(req, collection, user.id, locale)
    // answer: the caller's own party rows on others' bookings, with the times, the place and who booked
    return Response.json({ docs })
  },
})

export const linkedRegistrationsEndpoint = linkedEndpoint(REGISTRATIONS_SLUG)
export const linkedStaysEndpoint = linkedEndpoint(RESERVATIONS_SLUG)
