import {
  isolateObjectProperty,
  type Endpoint,
  type PayloadRequest,
} from 'payload'

import {
  afterAnswer,
  deliverQueuedMail,
  messagingOptions,
} from '@pravahaone/payload-messaging/server'
import { isPaymentMethod } from '@pravahaone/payload-payment/lib'
import { stripeConfigured } from '@pravahaone/payload-payment/stripe'
import { idOf } from '@pravahaone/shared'
import {
  readJsonBody,
  refuse,
  defaultLocaleOf,
  isSiteLocale,
  publishedWhere,
} from '@pravahaone/shared/payload'

import { createBookingCheckout } from '../server/checkout'
import { mailHeldRegistration } from '../server/held-registration'
import {
  hasBookableBed,
  lodgingPricing,
  type LodgingRequest,
} from '../server/lodging'
import { requireNamesOnFile } from '../server/names'
import { genderOf, validateParty } from '../server/party'
import {
  AlreadyRegistered,
  placeRegistration,
  registrationOpen,
  requireRegistrationTerms,
  type RegistrationTerms,
} from '../server/registration-placement'
import { resolveStayType } from '../server/stay-placement'
import { visitingGuest } from '../server/visitor'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration, User } from '../types'

/**
 * Cancels a registration left with no checkout to pay on, so its seat is freed
 * and a retry places it again instead of finding it. The placement has already
 * queued the confirmation, so the cancellation is emailed too, to the guest and
 * to staff.
 */
const releaseSeat = (req: PayloadRequest, id: number | string) =>
  req.payload.update({
    collection: REGISTRATIONS_SLUG,
    context: { checkoutClosed: true, skipRegistrationHooks: true },
    data: { status: 'cancelled' },
    depth: 0,
    id,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })

/**
 * Returns a copy of the request, with its own transaction and context, for work
 * done after the response: the email the request queued is already being sent,
 * and email added to it would wait for the scheduled run.
 */
const detachRequest = (req: PayloadRequest): PayloadRequest => {
  const later = isolateObjectProperty(req, ['context', 'transactionID'])
  later.context = {}
  return later
}

/** Returns whether a registration is confirmed and owes a payment now. */
const isDueNow = (registration: Registration): boolean =>
  registration.status === 'confirmed' &&
  registration.payment?.settlement === 'now' &&
  registration.payment.status === 'due'

/**
 * Creates a visitor's Stripe checkout after the response, on a request of its
 * own; when Stripe fails, the failure is logged and the seat freed.
 */
const createVisitorCheckout = async (
  req: PayloadRequest,
  registration: Registration,
  event: Event,
  locale: string,
): Promise<void> => {
  const later = detachRequest(req)
  try {
    await createBookingCheckout({
      booking: registration,
      collection: REGISTRATIONS_SLUG,
      locale,
      req: later,
      title: event.title,
      user: null,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: no Stripe page for a visitor; seat released',
      registrationId: registration.id,
    })
    await releaseSeat(later, registration.id)
  }
}

/**
 * Places a visitor's registration after the answer, from terms checked
 * before it: an address that holds a registration is sent that one again
 * (`mailHeldRegistration`); a new one is placed, its mail sent, and its
 * Stripe page made when it is paid now.
 */
const placeVisitorRegistration = async (
  request: Parameters<typeof placeRegistration>[0] & {
    terms: RegistrationTerms
  },
  locale: string,
): Promise<void> => {
  const { event, req } = request
  let registration: Registration
  try {
    registration = await placeRegistration({
      ...request,
      req: detachRequest(req),
    })
  } catch (error) {
    if (!(error instanceof AlreadyRegistered)) throw error
    await mailHeldRegistration(detachRequest(req), error.id)
    return
  }
  // The placement's mail was queued in its transaction, and the send it
  // asked for after the answer starts at once, before that commit.
  if (messagingOptions(req.payload).mail.afterResponse) {
    await deliverQueuedMail(req.payload)
  }
  if (isDueNow(registration))
    await createVisitorCheckout(req, registration, event, locale)
}

/**
 * `POST /api/registrations/request`: a member, or a visitor with no account, registers
 * for an event, naming the sessions, the party, the bed when the event offers one,
 * optionally how they mean to pay a registration settled on arrival
 * (`declaredMethod`), and `waiverAccepted`, without which the request is
 * refused. A visitor also gives `guest` (name, email, optional phone) and
 * answers the challenge (`visitingGuest`); their registration is the
 * guest's, one per address per event, and their bed is refused where it
 * is paid online, as their stay request is.
 * Answers a member 201 with the registration as the member may read it,
 * whose status says whether it is confirmed or waitlisted, and whose
 * `reservation` is the linked stay when one was booked; a confirmed
 * registration paid now also carries `checkoutUrl`, the Stripe page to pay
 * on. A visitor is answered 201 `{ sent: true }` whatever the address: the
 * registration, its ticket and the way to pay go by mail, and an address
 * that holds a registration already is sent that one again, so the answer
 * says nothing of who is registered.
 *
 * Where the event can book no bed (`hasBookableBed`), a visitor's
 * registration is placed after the answer, through the messaging plugin's
 * `mail.afterResponse` (before it, without one). Where it can, it is
 * placed before the answer, and a bed asked for is checked before the
 * address is looked up, so "no room" answers every address alike. A
 * visitor's Stripe page is made after the answer and is paid from the
 * ticket. When Stripe fails, the failure is logged and the seat released.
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

    // The event as published in the reader's language, or the default one.
    const event = (await req.payload
      .findOne({
        collection: EVENTS_SLUG,
        depth: 0,
        locale: locale as never,
        overrideAccess: true,
        where: {
          and: [
            { id: { equals: eventId } },
            publishedWhere(req.payload, EVENTS_SLUG, locale),
          ],
        },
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

    // A visitor's page is made after the answer, so a site that has lost
    // Stripe since the event was priced is refused here, for every address.
    if (
      guest &&
      event.pricing?.settlement === 'now' &&
      (event.pricing.mode ?? 'free') !== 'free' &&
      !stripeConfigured(req.payload)
    ) {
      throw refuse(
        503,
        'reservation.refusals.notSetUp',
        'Online payment is not configured.',
      )
    }

    // answer: a visitor's, the same whatever the address
    const sent = () => Response.json({ sent: true }, { status: 201 })
    const request = {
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
    }

    // With no bed to book, what refuses a visitor is in the terms, checked
    // here; the registration is placed after the answer, so its time
    // tells nothing of the address.
    if (guest && !hasBookableBed(req.payload, event)) {
      const terms = await requireRegistrationTerms(request)
      await afterAnswer(
        req.payload,
        () => placeVisitorRegistration({ ...request, terms }, locale),
        'reservation: a visitor registration was not placed',
      )
      return sent()
    }

    let registration: Registration
    try {
      registration = await placeRegistration(request)
    } catch (error) {
      if (!(error instanceof AlreadyRegistered)) throw error
      // After the answer, so that neither its time nor a failure tells a
      // registered address from a new one: the registration's lock it
      // waits for is held while Stripe makes a page.
      await afterAnswer(
        req.payload,
        () => mailHeldRegistration(detachRequest(req), error.id),
        'reservation: a registration was not mailed again',
      )
      return sent()
    }

    const payNow = isDueNow(registration)
    if (!user) {
      // The time Stripe takes would tell a new address from a registered
      // one, so the checkout is created after the response; the visitor pays
      // from the ticket in the email.
      if (payNow) {
        await afterAnswer(
          req.payload,
          () => createVisitorCheckout(req, registration, event, locale),
          'reservation: a task after the answer failed',
        )
      }
      return sent()
    }

    let checkoutUrl: null | string = null
    if (payNow) {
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
        await releaseSeat(req, registration.id)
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
