import { APIError } from 'payload'
import type { Endpoint } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  readJsonBody,
  requireUser,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { createBookingCheckout } from '../server/checkout'
import { getCheckInAnswer } from '../server/get-check-in-answer'
import { validateParty } from '../server/party'
import { getRefusalKey } from '../server/refusal-key'
import { changeRegistration } from '../server/registration-change'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { User } from '../types'

/**
 * The `PUT /api/registrations/:id/change` endpoint, which changes a placed
 * registration's sessions or party: `{ sessionIds?, party?, reason?,
 * severalSessions?, locale? }`, each of the first two the whole set as it
 * should be. The owner may change their own and is refused when the change does
 * not fit; staff may change any and go over capacity with a `reason`, recorded
 * on it. With a `reason` and `severalSessions`, they may also give several
 * sessions of an event attended in one.
 *
 * Answers with the registration as the caller may read it (the check-in desk
 * with its own view) and, when the change left something due on a booking paid
 * online, `checkoutUrl` for the difference.
 */
export const changeRegistrationEndpoint: Endpoint = {
  method: 'put',
  path: '/:id/change',
  handler: async (req) => {
    const user = requireUser(req, 'reservation.refusals.signInRequired')
    const id = req.routeParams?.id as string | undefined
    // server-string: a request no page sends
    if (!id) throw new APIError('Missing registration id.', 400)
    const body = await readJsonBody<{
      locale?: unknown
      party?: unknown
      reason?: unknown
      sessionIds?: unknown
      severalSessions?: unknown
    }>(req)
    const sessionIds = Array.isArray(body?.sessionIds)
      ? body.sessionIds.filter((s): s is string => typeof s === 'string')
      : undefined
    const party =
      body?.party === undefined
        ? undefined
        : validateParty(req.payload, body.party, { links: true })
    if (!sessionIds && !party) {
      // server-string: a request no page sends
      throw new APIError(
        'Nothing to change: give sessions, a party, or both.',
        400,
      )
    }
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : getDefaultLocale(req.payload)

    const registration = await changeRegistration({
      id: String(id),
      party,
      reason: typeof body?.reason === 'string' ? body.reason : undefined,
      req,
      sessionIds,
      severalSessions: body?.severalSessions === true,
    })

    let checkoutUrl: null | string = null
    const owner =
      typeof registration.customer === 'object' && registration.customer
        ? registration.customer
        : null
    if (
      owner &&
      String(owner.id) === String(user.id) &&
      registration.status === 'confirmed' &&
      registration.payment?.settlement === 'now' &&
      registration.payment.status === 'due'
    ) {
      const eventId = getId(registration.event)
      const event = await req.payload.findByID({
        collection: EVENTS_SLUG,
        id: eventId,
        depth: 0,
        overrideAccess: true,
      })
      // While a payment on the existing checkout is still processing, the
      // change is saved without a new checkout URL.
      checkoutUrl = await createBookingCheckout({
        booking: registration,
        collection: REGISTRATIONS_SLUG,
        locale,
        req,
        title: event.title,
        user: user as User,
      }).catch((error: unknown) => {
        if (getRefusalKey(error) === 'reservation.refusals.paymentProcessing') {
          return null
        }
        throw error
      })
    }
    // The check-in desk reads no registration through the collection, so it
    // is answered with its own view.
    const answer =
      (await req.payload.findByID({
        collection: REGISTRATIONS_SLUG,
        depth: 0,
        disableErrors: true,
        id: registration.id,
        overrideAccess: false,
        req,
      })) ?? (await getCheckInAnswer(req, registration.id))
    return Response.json({ ...answer, checkoutUrl })
  },
}
