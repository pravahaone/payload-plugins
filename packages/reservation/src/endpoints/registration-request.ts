import { isolateObjectProperty, type Endpoint } from 'payload'

import { isPaymentMethod } from '@pravahaone/payload-payment/lib'
import { idOf } from '@pravahaone/shared'
import {
  readJsonBody,
  refuse,
  defaultLocaleOf,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { createBookingCheckout } from '../server/checkout'
import { lodgingPricing, type LodgingRequest } from '../server/lodging'
import { requireNamesOnFile } from '../server/names'
import { genderOf, validateParty } from '../server/party'
import {
  placeRegistration,
  registrationOpen,
} from '../server/registration-placement'
import { resolveStayType } from '../server/stay-placement'
import { visitingGuest } from '../server/visitor'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, User } from '../types'

/**
 * `POST /api/registrations/request`: a member, or a visitor with no account, registers
 * for an event, naming the sessions, the party, the bed when the event offers one,
 * optionally how they mean to pay a registration settled on arrival
 * (`declaredMethod`), and `waiverAccepted`, without which the request is
 * refused. A visitor also gives `guest` (name, email, optional phone) and
 * answers the challenge (`visitingGuest`); their registration is the
 * guest's, one per address per event, and their bed is refused where it
 * is paid online, as their stay request is.
 * Answers 201 with the registration as the member may read it, whose
 * status says whether it is
 * confirmed or waitlisted, and whose `reservation` is the linked stay when
 * one was booked; a confirmed registration paid now also carries
 * `checkoutUrl`, the Stripe page to pay on.
 */
export const requestRegistrationEndpoint: Endpoint = {
  method: 'post',
  path: '/request',
  handler: async (req) => {
    const user = req.user as null | User
    if (user) requireNamesOnFile(req)

    const body = await readJsonBody<{
      chosenAmount?: unknown
      declaredMethod?: unknown
      eventId?: number | string
      gender?: unknown
      gift?: unknown
      guest?: unknown
      locale?: unknown
      lodging?: Partial<LodgingRequest>
      party?: unknown
      sessionIds?: string[]
      waiverAccepted?: unknown
    }>(req)
    const { chosenAmount, eventId, lodging, party, sessionIds } = body ?? {}
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : defaultLocaleOf(req.payload)
    const guest = user ? null : await visitingGuest(req, body?.guest, locale)

    if (!eventId || !Array.isArray(sessionIds)) {
      throw refuse(
        400,
        'reservation.refusals.sessionNeeded',
        'An event and its sessions must be selected.',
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
    if (!event || !registrationOpen(event)) {
      throw refuse(
        400,
        'reservation.refusals.eventNotOpen',
        'This event is not open for registration.',
      )
    }

    // A visitor's bed paid online would be paid from an account page they
    // do not have, as a stay they ask for on its own would be.
    if (
      guest &&
      lodging?.requested &&
      (event.lodging?.offer ?? 'none') !== 'none'
    ) {
      const bed = lodgingPricing(
        event,
        await resolveStayType(
          req,
          (event.lodging?.stayTypes ?? []).map((type) => idOf(type)),
        ),
      )
      if (bed && bed.mode !== 'free' && bed.settlement === 'now') {
        throw refuse(
          400,
          'reservation.refusals.signInToPayOnline',
          'A stay paid online is booked from an account. Sign in to request it.',
        )
      }
    }

    const registration = await placeRegistration({
      chosenAmount: typeof chosenAmount === 'number' ? chosenAmount : null,
      customerId: user?.id ?? null,
      declaredMethod: isPaymentMethod(body?.declaredMethod)
        ? body.declaredMethod
        : null,
      event,
      gender: genderOf(req.payload, body?.gender),
      gift: body?.gift,
      guest,
      lodging: {
        checkIn:
          typeof lodging?.checkIn === 'string' ? lodging.checkIn : undefined,
        checkOut:
          typeof lodging?.checkOut === 'string' ? lodging.checkOut : undefined,
        chosenAmount:
          typeof lodging?.chosenAmount === 'number'
            ? lodging.chosenAmount
            : null,
        requested: Boolean(lodging?.requested),
      },
      locale,
      party: validateParty(req.payload, party, { links: Boolean(user) }),
      req,
      sessionIds,
      waiverAccepted: body?.waiverAccepted === true,
    })

    let checkoutUrl: null | string = null
    if (
      registration.status === 'confirmed' &&
      registration.payment?.settlement === 'now' &&
      registration.payment.status === 'due'
    ) {
      try {
        checkoutUrl = await createBookingCheckout({
          booking: registration,
          collection: REGISTRATIONS_SLUG,
          locale,
          req,
          title: event.title,
          user,
        })
      } catch (error) {
        // A seat with no page to pay on goes back, so a retry places the
        // registration again rather than meeting it. The placement has
        // already queued the member's confirmation, so the cancellation is
        // mailed too, to them and to staff.
        await req.payload.update({
          collection: REGISTRATIONS_SLUG,
          context: { checkoutClosed: true, skipRegistrationHooks: true },
          data: { status: 'cancelled' },
          depth: 0,
          id: registration.id,
          overrideAccess: true,
          req: isolateObjectProperty(req, 'context'),
        })
        throw error
      }
    }
    return Response.json(
      {
        ...((await req.payload.findByID({
          collection: REGISTRATIONS_SLUG,
          depth: 0,
          disableErrors: true,
          id: registration.id,
          overrideAccess: false,
          req,
        })) ?? {
          id: registration.id,
          status: registration.status,
        }),
        checkoutUrl,
      },
      { status: 201 },
    )
  },
}
