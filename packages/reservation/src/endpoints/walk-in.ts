import type { Endpoint } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'
import {
  readJsonBody,
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import {
  canCheckInGuestsAnywhere,
  canCheckInGuestsAt,
} from '../access/predicates'
import { createNotYourEventError } from '../server/check-in'
import { getCheckInAnswer } from '../server/get-check-in-answer'
import { validateParty } from '../server/party'
import { placeRegistration } from '../server/registration-placement'
import { EVENTS_SLUG } from '../slugs'
import type { Event } from '../types'

/**
 * The `POST /api/registrations/walk-in` endpoint, where staff register someone
 * at the check-in desk: `{ eventId, sessionIds, party?, guest }`, the guest as
 * a hosted guest (a name, and an email or phone when they have one), whether or
 * not they have an account. Answers 201 with the desk's view of the
 * registration (`getCheckInAnswer`), whose `code` opens it at the desk.
 *
 * The desk cannot look up a member, so it never names an account: staff attach
 * the registration to one in the admin panel, and a sign-up that verifies the
 * guest's email attaches it automatically. The waiver is accepted at the desk,
 * in its language, with the staff member recorded as witness. Capacity is
 * checked as for any request: confirmed when the party fits, else waitlisted
 * for staff to approve with a reason.
 */
export const walkInEndpoint: Endpoint = {
  method: 'post',
  path: '/walk-in',
  handler: async (req) => {
    if (!canCheckInGuestsAnywhere(req)) {
      throw createRefusalError(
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
      : getDefaultLocale(req.payload)
    if (!eventId || sessionIds.length === 0) {
      throw createRefusalError(
        400,
        'reservation.refusals.sessionNeeded',
        'An event and its sessions must be selected.',
      )
    }
    const name = typeof guest?.name === 'string' ? guest.name.trim() : ''
    if (!name) {
      throw createRefusalError(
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
      throw createRefusalError(
        400,
        'reservation.refusals.eventNotOpen',
        'This event is not open for registration.',
      )
    }
    if (!(await canCheckInGuestsAt(req, event))) throw createNotYourEventError()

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
    return Response.json(await getCheckInAnswer(req, registration.id), {
      status: 201,
    })
  },
}
