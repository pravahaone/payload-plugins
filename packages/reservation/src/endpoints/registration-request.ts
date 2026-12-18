import {
  isolateObjectProperty,
  type Endpoint,
  type PayloadRequest,
} from 'payload'

import {
  runTaskAfterResponse,
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import { isPaymentMethod } from '@pravahaone/payload-payment/lib'
import { isStripeConfigured } from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'
import {
  readJsonBody,
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
  buildPublishedWhere,
} from '@pravahaone/shared/payload'

import { createBookingCheckout } from '../server/checkout'
import { sendHeldRegistrationEmail } from '../server/held-registration'
import {
  hasBookableBed,
  getLodgingPricing,
  type LodgingRequest,
} from '../server/lodging'
import { assertNamesOnFile } from '../server/names'
import { getGender, validateParty } from '../server/party'
import {
  AlreadyRegisteredError,
  placeRegistration,
  isRegistrationOpen,
  requireRegistrationTerms,
  type RegistrationTerms,
} from '../server/registration-placement'
import { resolveStayType } from '../server/stay-placement'
import { resolveVisitorGuest } from '../server/visitor'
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
 * Places a visitor's registration after the response, from terms checked before
 * it. An address that holds a registration is sent that one again
 * (`sendHeldRegistrationEmail`); a new one is placed, its email sent, and its
 * Stripe checkout created when it is paid now.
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
    if (!(error instanceof AlreadyRegisteredError)) throw error
    await sendHeldRegistrationEmail(detachRequest(req), error.id)
    return
  }
  // The send scheduled for after the response started before the placement
  // committed the email it queued, so that email is delivered here.
  if (getMessagingOptions(req.payload).mail.afterResponse) {
    await deliverQueuedMail(req.payload)
  }
  if (isDueNow(registration))
    await createVisitorCheckout(req, registration, event, locale)
}

/**
 * The `POST /api/registrations/request` endpoint, where a member, or a visitor
 * with no account, registers for an event: the sessions, the party, the bed
 * when the event offers one, optionally how they will pay a registration paid
 * on arrival (`declaredMethod`), and `waiverAccepted`, without which the
 * request is refused.
 *
 * A visitor also gives `guest` (name, email, optional phone) and passes the
 * captcha (`resolveVisitorGuest`); their registration is the guest's, one per
 * address per event, and a bed paid online is refused them, as their stay
 * request is.
 *
 * A member is answered 201 with the registration as they may read it: its
 * status, its linked stay in `reservation` when one was booked, and
 * `checkoutUrl` when a confirmed registration is paid now. A visitor is
 * answered 201 `{ sent: true }` whatever the address; the registration, its
 * ticket and how to pay go by email, and an address that already holds a
 * registration is sent that one again, so the answer reveals nothing of who is
 * registered.
 *
 * Where the event can book no bed (`hasBookableBed`), a visitor's registration
 * is placed after the response, through the messaging plugin's
 * `mail.afterResponse` (before it, without one). Where it can, it is placed
 * before the response, and a requested bed is checked before the address is
 * looked up, so "no room" answers every address alike. A visitor's Stripe
 * checkout is created after the response and paid from the ticket; when Stripe
 * fails, the failure is logged and the seat freed.
 */
export const requestRegistrationEndpoint: Endpoint = {
  method: 'post',
  path: '/request',
  handler: async (req) => {
    const user = req.user as null | User
    if (user) assertNamesOnFile(req)

    const body = await readJsonBody<{
      chosenAmount?: unknown
      declaredMethod?: unknown
      eventId?: number | string
      gender?: unknown
      donation?: unknown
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
      : getDefaultLocale(req.payload)
    const guest = user
      ? null
      : await resolveVisitorGuest(req, body?.guest, locale)

    if (!eventId || !Array.isArray(sessionIds)) {
      throw createRefusalError(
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
            buildPublishedWhere(req.payload, EVENTS_SLUG, locale),
          ],
        },
      })
      .catch(() => null)) as Event | null
    if (!event || !isRegistrationOpen(event)) {
      throw createRefusalError(
        400,
        'reservation.refusals.eventNotOpen',
        'This event is not open for registration.',
      )
    }

    // A bed paid online is paid from an account page, which a visitor does
    // not have, as for a stay requested on its own.
    if (
      guest &&
      lodging?.requested &&
      (event.lodging?.offer ?? 'none') !== 'none'
    ) {
      const bed = getLodgingPricing(
        event,
        await resolveStayType(
          req,
          (event.lodging?.stayTypes ?? []).map((type) => getId(type)),
        ),
      )
      if (bed && bed.mode !== 'free' && bed.settlement === 'now') {
        throw createRefusalError(
          400,
          'reservation.refusals.signInToPayOnline',
          'A stay paid online is booked from an account. Sign in to request it.',
        )
      }
    }

    // An app that lost Stripe after the event was priced takes no request
    // that must be paid online: a visitor's is refused here, for every
    // address, and a member's below, once what it would owe is known.
    const cannotPayOnline =
      event.pricing?.settlement === 'now' &&
      (event.pricing.mode ?? 'free') !== 'free' &&
      !isStripeConfigured(req.payload)
    const notSetUp = () =>
      createRefusalError(
        503,
        'reservation.refusals.notSetUp',
        'Online payment is not configured.',
      )
    if (guest && cannotPayOnline) throw notSetUp()

    // answer: a visitor's, the same whatever the address
    const sent = () => Response.json({ sent: true }, { status: 201 })
    const request = {
      chosenAmount: typeof chosenAmount === 'number' ? chosenAmount : null,
      customerId: user?.id ?? null,
      declaredMethod: isPaymentMethod(body?.declaredMethod)
        ? body.declaredMethod
        : null,
      event,
      gender: getGender(req.payload, body?.gender),
      donation: body?.donation,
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

    // With no bed to book, every refusal is in the terms, checked here; the
    // registration is placed after the response, so its timing reveals
    // nothing of the address.
    if (guest && !hasBookableBed(req.payload, event)) {
      const terms = await requireRegistrationTerms(request)
      await runTaskAfterResponse(
        req.payload,
        () => placeVisitorRegistration({ ...request, terms }, locale),
        'reservation: a visitor registration was not placed',
      )
      return sent()
    }

    // A member who would owe is refused before anything is placed or mailed;
    // one who owes nothing is registered as on any app.
    const terms = user ? await requireRegistrationTerms(request) : undefined
    if (cannotPayOnline && (terms?.amountAgreed ?? 0) > 0) throw notSetUp()

    let registration: Registration
    try {
      registration = await placeRegistration(
        terms ? { ...request, terms } : request,
      )
    } catch (error) {
      if (!(error instanceof AlreadyRegisteredError)) throw error
      // After the response, so neither its timing nor a failure tells a
      // registered address from a new one: the lock it waits for is held
      // while Stripe creates a checkout.
      await runTaskAfterResponse(
        req.payload,
        () => sendHeldRegistrationEmail(detachRequest(req), error.id),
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
        await runTaskAfterResponse(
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
