import type { Endpoint } from 'payload'

import {
  getDefaultLocale,
  isSiteLocale,
  requireUser,
} from '@pravahaone/shared/payload'

import { getLinkedBookings } from '../server/linked-view'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

/**
 * Returns the `GET /api/{registrations,reservations}/linked` endpoint: the
 * bookings others made with the signed-in person as a linked guest, as that
 * person may see them (`getLinkedBookings`), in the language `?locale=` names.
 * The collections' own read access leaves these bookings out, so a query cannot
 * reach a field this view hides.
 */
const createLinkedEndpoint = (
  collection: typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG,
): Endpoint => ({
  method: 'get',
  path: '/linked',
  handler: async (req) => {
    const user = requireUser(req, 'reservation.refusals.signInRequired')
    const locale = isSiteLocale(req.payload, req.query?.locale)
      ? req.query.locale
      : getDefaultLocale(req.payload)
    const docs = await getLinkedBookings(req, collection, user.id, locale)
    // answer: the caller's party entries on others' bookings, and who booked
    return Response.json({ docs })
  },
})

export const linkedRegistrationsEndpoint =
  createLinkedEndpoint(REGISTRATIONS_SLUG)
export const linkedStaysEndpoint = createLinkedEndpoint(RESERVATIONS_SLUG)
