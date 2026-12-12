import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import {
  readJsonBody,
  refuse,
  defaultLocaleOf,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { checkInGuestsAnywhere, checkInGuestsAt } from '../access/predicates'
import { notYourEvent } from '../server/check-in'
import { checkInAnswer } from '../server/check-in-answer'
import { validateParty } from '../server/party'
import { placeRegistration } from '../server/registration-placement'
import { EVENTS_SLUG } from '../slugs'
import type { Event } from '../types'

/**
 * `POST /api/registrations/walk-in`. Staff register someone at the desk: `{ eventId, sessionIds, party?, guest }`, a
 * hosted guest (a name, and an email or phone when they have one),
 * whether or not they hold an account. The desk cannot look a member up,
 * so it never names an account: whoever looks after bookings attaches the
 * registration to one in the panel, and a sign-up that verifies the
 * guest's email attaches it by itself. The waiver is accepted at the desk, in the desk's language,
 * with the staff member stamped as the acceptor. Placed under the same
 * capacity rule as a request from the account page: confirmed when the
 * party fits, waitlisted when it does not, for the desk to approve with
 * a reason if the hall can take them. Answers 201 with the desk's view of
 * the registration (`checkInAnswer`), whose `code` opens its desk screen.
 */
export const walkInEndpoint: Endpoint = {
  method: 'post',
  path: '/walk-in',
  handler: async (req) => {
    if (!checkInGuestsAnywhere(req)) {
      throw refuse(
        403,
        'reservation.refusals.checkIn.staffOnly',
        'Only staff may check people in.',
      )
    }
    const body = await readJsonBody<{
      eventId?: number | string
      guest?: {
        email?: unknown
        honorific?: unknown
        name?: unknown
        phone?: unknown
      }
      locale?: unknown
      party?: unknown
      /** Why a party larger than the event allows is accepted; recorded. */
      reason?: unknown
      sessionIds?: unknown
    }>(req)
    const { eventId, guest } = body ?? {}
    const sessionIds = Array.isArray(body?.sessionIds)
      ? body.sessionIds.filter((id): id is string => typeof id === 'string')
      : []
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : defaultLocaleOf(req.payload)
    if (!eventId || sessionIds.length === 0) {
      throw refuse(
        400,
        'reservation.refusals.sessionNeeded',
        'An event and its sessions must be selected.',
      )
    }
    const name = typeof guest?.name === 'string' ? guest.name.trim() : ''
    if (!name) {
      throw refuse(
        400,
        'reservation.refusals.checkIn.guestNameNeeded',
        "The guest's name is needed.",
      )
    }

    const event = (await req.payload
      .findByID({
        collection: EVENTS_SLUG,
        id: eventId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)) as Event | null
    if (event?._status !== 'published') {
      throw refuse(
        400,
        'reservation.refusals.eventNotOpen',
        'This event is not open for registration.',
      )
    }
    if (!(await checkInGuestsAt(req, event))) throw notYourEvent()

    const registration = await placeRegistration({
      customerId: null,
      event,
      guest: {
        email:
          typeof guest?.email === 'string' && guest.email.trim()
            ? normalizeEmail(guest.email)
            : null,
        honorific:
          typeof guest?.honorific === 'string'
            ? guest.honorific.trim() || null
            : null,
        locale,
        name,
        phone:
          typeof guest?.phone === 'string' ? guest.phone.trim() || null : null,
      },
      locale,
      party: validateParty(req.payload, body?.party),
      partyReason: typeof body?.reason === 'string' ? body.reason : undefined,
      placedByStaff: true,
      req,
      sessionIds,
      waiverAccepted: true,
    })
    return Response.json(await checkInAnswer(req, registration.id), {
      status: 201,
    })
  },
}
