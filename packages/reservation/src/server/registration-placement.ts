import {
  APIError,
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
  type Where,
} from 'payload'

import type { PaymentMethod } from '@pravahaone/payload-payment/lib'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import { partyFits, seatsOf } from '../lib/capacity'
import { acceptedGift, awaitsVouch, PricingError, quote } from '../lib/pricing'
import {
  SEAT_HOLDING_STATUSES,
  type RegistrationStatus,
} from '../lib/registration-status'
import { currencyOf, reservationOptions } from '../options'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, EventSession, Registration } from '../types'
import { keepingContext } from './keeping-context'
import { lodgingFor, type LodgingRequest } from './lodging'
import { reasonPastLargestParty, requireNames, type Gender } from './party'
import { pricingRefusal } from './pricing-refusal'
import { eventTimeZone } from './time-zone'
import { eventAskedWaiver } from './waiver'

type PartyRow = NonNullable<Registration['party']>[number]

/**
 * A hosted guest as the check-in desk enters one: a name and contact details.
 */
export type HostedGuestInput = {
  email?: null | string
  honorific?: null | string
  locale?: null | string
  name: string
  phone?: null | string
}

/**
 * Returns a registration's sessions, copied from the event so the registration
 * reads on its own and the deadline has a start to measure from.
 */
export const snapshotSessions = (sessions: EventSession[]) =>
  sessions.map((session) => ({
    endTime: session.endTime,
    label: session.label ?? undefined,
    session: session.id ?? '',
    startTime: session.startTime,
  }))

/**
 * Locks the event for the request's transaction, so placements for one event
 * run one after another and two requests for the last seats never both fit. The
 * lock (`lockRow`) updates the event's `updatedAt` with every placement.
 */
export const lockEvent = (req: PayloadRequest, eventId: number | string) =>
  lockRow(req, { collection: EVENTS_SLUG, id: eventId })

/**
 * Returns the seats held per session of an event, from the registrations that
 * hold seats.
 */
export const heldSeats = async ({
  event,
  payload,
  req,
}: {
  event: Pick<Event, 'id' | 'party' | 'sessions'>
  payload: Payload
  /** The request whose transaction the count joins, when there is one. */
  req?: PayloadRequest
}): Promise<Map<string, number>> => {
  const held = new Map<string, number>()
  for (const session of event.sessions ?? []) held.set(session.id ?? '', 0)

  const holding = await payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { party: { ageGroup: true }, sessions: true },
    where: {
      and: [
        { event: { equals: event.id } },
        { status: { in: SEAT_HOLDING_STATUSES } },
      ],
    },
  })
  for (const registration of holding.docs as Pick<
    Registration,
    'party' | 'sessions'
  >[]) {
    const seats = seatsOf(event, registration.party)
    for (const attended of registration.sessions ?? []) {
      held.set(attended.session, (held.get(attended.session) ?? 0) + seats)
    }
  }
  return held
}

/** Whether a party taking `seats` (`seatsOf`) fits every session it asks for, given the seats held. */
export const fits = (
  event: Pick<Event, 'sessions'>,
  held: Map<string, number>,
  sessionIds: readonly string[],
  seats: number,
): boolean =>
  partyFits(
    sessionIds.map((sessionId) => {
      const session = (event.sessions ?? []).find(
        (candidate) => candidate.id === sessionId,
      )
      return {
        // A session gone holds no one; one with no capacity sets no limit.
        capacity: session ? (session.capacity ?? null) : 0,
        held: held.get(sessionId) ?? 0,
      }
    }),
    seats,
  )

/**
 * Returns the sessions a registration asks for, checked against the event: each
 * must exist and be named once, and when `attendance` is `'whole-event'` every
 * session must be included.
 */
export const selectSessions = (
  event: Pick<Event, 'attendance' | 'sessions'>,
  sessionIds: readonly string[],
): EventSession[] => {
  const all = event.sessions ?? []
  if (sessionIds.length === 0) {
    throw refuse(
      400,
      'reservation.refusals.sessionNeeded',
      'At least one session must be selected.',
    )
  }
  const selected = sessionIds.map((sessionId, index) => {
    const session = all.find((candidate) => candidate.id === sessionId)
    // A session named twice would hold a seat for each copy.
    if (!session || sessionIds.indexOf(sessionId) !== index) {
      throw refuse(
        400,
        'reservation.refusals.sessionGone',
        'One of the selected sessions no longer exists on this event.',
      )
    }
    return session
  })
  if (event.attendance === 'whole-event' && selected.length !== all.length) {
    throw refuse(
      400,
      'reservation.refusals.wholeEventOnly',
      'This event is attended as a whole; every session must be selected.',
    )
  }
  return selected
}

/**
 * Place one registration for an event (a member's, or a hosted guest's
 * that staff book at the desk), confirmed when the
 * party fits every selected session's capacity, waitlisted otherwise, or
 * confirmed regardless when staff override with a reason. A cancelled
 * registration by the same member, or by a visitor at the same address, is
 * reopened rather than duplicated; an open one refuses a second. A guest
 * staff book has no account to hold one per event, so each booking is its
 * own row. Runs in one transaction under the event's
 * lock, so the count it reads is the count it commits against; a
 * confirmed registration that asked for a bed gets its linked stay in
 * the same transaction (`linkedStayFollows`), and no free room refuses
 * the registration. The event's waiver, where it names one, must be
 * accepted; the acceptance is stamped on the way in, and the event's
 * wording frozen if this is its first registration
 * (`stampWaiverAcceptance`).
 */
export const placeRegistration = async ({
  chosenAmount,
  customerId,
  declaredMethod,
  event,
  gender,
  gift,
  guest,
  locale,
  lodging,
  overrideReason,
  party,
  partyReason,
  placedByStaff,
  req,
  sessionIds,
  waiverAccepted,
}: {
  /** The guest's amount per unit on a sliding scale or a donation, in the smallest unit. */
  chosenAmount?: null | number
  /** The member registering; absent for a hosted guest. */
  customerId?: null | number | string
  /** How the guest said they will pay a registration settled on arrival, if they said. */
  declaredMethod?: null | PaymentMethod
  event: Event
  /** The registrant's gender, one of the site's; kept only where a bed is asked for. */
  gender?: Gender
  /**
   * The gift the guest adds beside the price, in the smallest unit, where
   * the price invites one (`acceptedGift` decides; anything else is none).
   */
  gift?: unknown
  /** The guest staff book, or a visitor booking for themselves, when no member is; exactly one of the two. */
  guest?: HostedGuestInput | null
  /** The site language the guest read the waiver in; the default when unknown. */
  locale?: string
  /** The bed asked for, read only when the event offers lodging. */
  lodging?: LodgingRequest
  /** Staff's reason for confirming over capacity; absent for a member's request. */
  overrideReason?: string
  party: PartyRow[]
  /**
   * Staff's reason for a party larger than the event allows
   * (`reasonPastLargestParty`): recorded as the registration's override
   * reason, without confirming it past capacity.
   */
  partyReason?: string
  /**
   * Staff make this booking for the guest, at the desk or on the phone:
   * the person placing it is the person vouching for it, so it never waits
   * for a vouch.
   */
  placedByStaff?: boolean
  req: PayloadRequest
  sessionIds: readonly string[]
  /** The event's waiver, accepted; a request without it is refused where the event asks one. */
  waiverAccepted: boolean
}): Promise<Registration> => {
  if (!waiverAccepted && (await eventAskedWaiver(req, event))) {
    throw refuse(
      400,
      'reservation.refusals.waiverNeeded',
      'The waiver must be accepted to register for this event.',
    )
  }
  await requireNames(req, event, party)
  if (!customerId && !guest?.name) {
    // server-string: the walk-in endpoint refuses a nameless guest first
    throw new APIError('A registration needs a member or a named guest.', 400)
  }
  const selected = selectSessions(event, sessionIds)
  const lodgingData = lodgingFor(
    event,
    selected,
    lodging,
    lodging?.requested
      ? await eventTimeZone(req.payload, event, req)
      : undefined,
  )
  const guestCount = party.length + 1
  const pastLargest = reasonPastLargestParty({
    event,
    guestCount,
    payload: req.payload,
    reason: partyReason,
    staff: Boolean(placedByStaff),
  })
  let amountAgreed: number
  try {
    amountAgreed = quote(event.pricing, {
      chosen: chosenAmount,
      guestCount,
      sessions: selected.length,
    })
  } catch (error) {
    if (error instanceof PricingError) throw pricingRefusal(error)
    throw error
  }
  return withTransaction(req, async () => {
    await lockEvent(req, event.id)

    // A member holds one registration per event, and so does a visitor's
    // address; each hosted guest's booking is its own.
    const holder: null | Where = customerId
      ? { customer: { equals: customerId } }
      : !placedByStaff && guest?.email
        ? { 'guest.email': { equals: guest.email } }
        : null
    const previous = holder
      ? await req.payload.findOne({
          collection: REGISTRATIONS_SLUG,
          depth: 0,
          overrideAccess: true,
          req,
          where: { and: [{ event: { equals: event.id } }, holder] },
        })
      : null
    if (previous && previous.status !== 'cancelled') {
      throw refuse(
        409,
        'reservation.refusals.alreadyRegistered',
        'You are already registered for this event. Cancel that registration to change it.',
      )
    }

    const settlement = event.pricing?.settlement ?? 'on-arrival'
    const held = await heldSeats({ event, payload: req.payload, req })
    // A reopened registration keeps its payment entries, so what it paid
    // counts.
    const waits =
      !placedByStaff &&
      awaitsVouch(event.pricing, {
        amountAgreed,
        amountPaid: previous?.payment?.amountPaid ?? 0,
        settlement,
      })
    const status: RegistrationStatus = overrideReason
      ? 'confirmed'
      : !fits(event, held, sessionIds, seatsOf(event, party))
        ? 'waitlisted'
        : waits
          ? 'pending'
          : 'confirmed'

    const data = {
      customer: customerId ?? null,
      event: event.id,
      guest: customerId ? undefined : guest,
      // Gender is for room allocation, kept only where a bed is asked for.
      gender: lodgingData.requested ? (gender ?? null) : null,
      lodging: lodgingData,
      overrideReason: overrideReason ?? pastLargest ?? null,
      party: lodgingData.requested
        ? party
        : party.map((row) => ({ ...row, gender: undefined })),
      payment: {
        // A reopened registration keeps its payment entries and what was paid.
        amountAgreed,
        currency: currencyOf(event.pricing, req.payload),
        declaredMethod:
          amountAgreed > 0 && settlement === 'on-arrival'
            ? (declaredMethod ?? null)
            : null,
        gift: acceptedGift(gift, {
          amountAgreed,
          gifts: reservationOptions(req.payload).gifts,
          pricing: event.pricing,
        }),
        settlement: amountAgreed > 0 ? settlement : null,
        stripeCheckoutSessionId: null,
        stripePaymentIntentId: null,
      },
      reservation: null,
      sessions: snapshotSessions(selected),
      status,
      waiver: { accepted: true, locale: locale ?? null },
    }
    const placed = (
      previous
        ? await keepingContext(req, () =>
            req.payload.update({
              collection: REGISTRATIONS_SLUG,
              id: previous.id,
              context: {
                placingRegistration: true,
                restampWaiver: true,
                skipRegistrationHooks: true,
              },
              data: data as never,
              overrideAccess: true,
              req: isolateObjectProperty(req, 'context'),
            }),
          )
        : await keepingContext(req, () =>
            req.payload.create({
              collection: REGISTRATIONS_SLUG,
              context: {
                placingRegistration: true,
                skipRegistrationHooks: true,
              },
              data: data as never,
              overrideAccess: true,
              req: isolateObjectProperty(req, 'context'),
            }),
          )
    ) as Registration
    return placed
  })
}

/** Whether registration is open: published, not called off, `registrationOpen`, and not already over. */
export const registrationOpen = (event: Event): boolean =>
  event._status === 'published' &&
  !event.cancelled &&
  event.registrationOpen !== false &&
  (event.sessions ?? []).some(
    (session) => new Date(session.endTime).getTime() > Date.now(),
  )
