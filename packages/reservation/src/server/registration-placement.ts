import {
  APIError,
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
  type Where,
} from 'payload'

import { normalizePhoneNumber } from '@pravahaone/payload-fields/phone'
import type { PaymentMethod } from '@pravahaone/payload-payment/lib'
import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import { canSeatParty, countSeats } from '../lib/capacity'
import {
  getAcceptedDonationAmount,
  isAwaitingVouch,
  PricingError,
  quoteBooking,
} from '../lib/pricing'
import {
  SEAT_HOLDING_STATUSES,
  type RegistrationStatus,
} from '../lib/registration-status'
import { isWithinRegistrationWindow } from '../lib/registration-window'
import { getCurrency, getReservationOptions } from '../options'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, EventSession, Registration } from '../types'
import { createPricingRefusal } from './create-pricing-refusal'
import { assertBedFree, resolveLodging, type LodgingRequest } from './lodging'
import {
  requireReasonPastLargestParty,
  assertPartyNamed,
  type Gender,
} from './party'
import { getEventTimezone } from './time-zone'
import { resolveEventWaiver, requireWaiverText } from './waiver'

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
    firstDay: session.firstDay ?? null,
    label: session.label ?? undefined,
    lastDay: session.lastDay ?? null,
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
export const getHeldSeats = async ({
  event,
  excluding = [],
  payload,
  req,
}: {
  event: Pick<Event, 'id' | 'party' | 'sessions'>
  /** Registrations left out of the count, which the caller counts itself. */
  excluding?: readonly (number | string)[]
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
        ...(excluding.length > 0 ? [{ id: { not_in: excluding } }] : []),
      ],
    },
  })
  for (const registration of holding.docs as Pick<
    Registration,
    'party' | 'sessions'
  >[]) {
    const seats = countSeats(event, registration.party)
    for (const attended of registration.sessions ?? []) {
      held.set(attended.session, (held.get(attended.session) ?? 0) + seats)
    }
  }
  return held
}

/**
 * Returns whether a party taking `seats` (`countSeats`) fits every session it
 * asks for, given the seats held.
 */
export const canSeatPartyAtEvent = (
  event: Pick<Event, 'sessions'>,
  held: Map<string, number>,
  sessionIds: readonly string[],
  seats: number,
): boolean =>
  canSeatParty(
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
 * Returns whether a request names several sessions of a one-session event,
 * other than exactly the sessions the registration already has (`held`).
 * Members are refused this. Staff who may go over capacity can do it when they
 * change a registration, with a reason.
 */
export const asksSeveralSessions = (
  event: Pick<Event, 'attendance'>,
  sessionIds: readonly string[],
  held: readonly string[] = [],
): boolean =>
  event.attendance === 'one-session' &&
  sessionIds.length > 1 &&
  !(
    sessionIds.length === held.length &&
    sessionIds.every((sessionId) => held.includes(sessionId))
  )

/**
 * Returns the sessions a registration asks for, checked against the event: each
 * must exist and be named once; when `attendance` is `'whole-event'` every
 * session must be included, and when it is `'one-session'` only one.
 *
 * `held` are the sessions a registration being changed already has. One that
 * holds several of an event attended in one keeps them, so a change that
 * names the same ones passes; any other must come down to one, unless staff
 * give it `several` (`asksSeveralSessions`).
 */
export const selectSessions = (
  event: Pick<Event, 'attendance' | 'sessions'>,
  sessionIds: readonly string[],
  held: readonly string[] = [],
  several = false,
): EventSession[] => {
  const all = event.sessions ?? []
  if (sessionIds.length === 0) {
    throw createRefusalError(
      400,
      'reservation.refusals.sessionNeeded',
      'At least one session must be selected.',
    )
  }
  const selected = sessionIds.map((sessionId, index) => {
    const session = all.find((candidate) => candidate.id === sessionId)
    // A session named twice would hold a seat for each copy.
    if (!session || sessionIds.indexOf(sessionId) !== index) {
      throw createRefusalError(
        400,
        'reservation.refusals.sessionGone',
        'One of the selected sessions no longer exists on this event.',
      )
    }
    return session
  })
  if (event.attendance === 'whole-event' && selected.length !== all.length) {
    throw createRefusalError(
      400,
      'reservation.refusals.wholeEventOnly',
      'This event is attended as a whole; every session must be selected.',
    )
  }
  if (asksSeveralSessions(event, sessionIds, held) && !several) {
    throw createRefusalError(
      400,
      'reservation.refusals.oneSessionOnly',
      'Choose only one session of this event.',
    )
  }
  return selected
}

/**
 * Refuses a guest a session that is over, other than one the registration
 * already has (`held`). An event attended as a whole takes every session, so
 * one that is over stops nobody.
 */
export const assertSessionsNotOver = (
  event: Pick<Event, 'attendance'>,
  selected: readonly EventSession[],
  held: readonly string[] = [],
): void => {
  if (event.attendance === 'whole-event') return
  const now = Date.now()
  if (
    selected.some(
      (session) =>
        Date.parse(session.endTime) <= now && !held.includes(session.id ?? ''),
    )
  ) {
    throw createRefusalError(
      400,
      'reservation.refusals.sessionOver',
      'That session is over. Choose another.',
    )
  }
}

/** Refuses a registration at a cancelled event. */
export const assertEventNotCancelled = async (
  req: PayloadRequest,
  eventId: number | string,
): Promise<void> => {
  const { cancelled } = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    id: eventId,
    overrideAccess: true,
    req,
    select: { cancelled: true },
  })) as Pick<Event, 'cancelled'>
  if (cancelled) {
    throw createRefusalError(
      400,
      'reservation.refusals.eventNotOpen',
      'This event is not open for registration.',
    )
  }
}

/**
 * The error thrown when a visitor gives an address that already holds a
 * registration for the event, as a visitor or as a member's account: `id` is
 * that registration, whose guest is emailed it again
 * (`sendHeldRegistrationEmail`).
 */
export class AlreadyRegisteredError extends Error {
  constructor(readonly id: number | string) {
    // server-string: caught by the request endpoint, never answered
    super('The address holds a registration for this event already.')
  }
}

/** What a registration is placed from: the request and who places it. */
type RegistrationPlacementInput = {
  /**
   * The guest's amount per unit on a sliding scale or a suggested amount,
   * in the smallest unit.
   */
  chosenAmount?: null | number
  /** The member registering; absent for a hosted guest. */
  customerId?: null | number | string
  /**
   * How the guest said they will pay a registration paid on arrival, if they
   * said.
   */
  declaredMethod?: null | PaymentMethod
  event: Event
  /**
   * The registrant's gender, one of the app's; kept only where a bed is asked
   * for.
   */
  gender?: Gender
  /**
   * The donation the guest adds to the price, in the smallest unit, where the
   * price invites one (`getAcceptedDonationAmount` decides; else none).
   */
  donation?: unknown
  /**
   * The guest staff book, or a visitor booking for themselves, when no member
   * is; exactly one of the two.
   */
  guest?: HostedGuestInput | null
  /**
   * The app language the guest read the waiver in; the default when unknown.
   */
  locale?: string
  /** The bed asked for, read only when the event offers lodging. */
  lodging?: LodgingRequest
  /**
   * Staff's reason for confirming over capacity; absent for a member's
   * request.
   */
  overrideReason?: string
  party: PartyRow[]
  /**
   * Staff's reason for a party larger than the event allows
   * (`requireReasonPastLargestParty`): recorded as the registration's override
   * reason, without confirming it past capacity.
   */
  partyReason?: string
  /**
   * Whether staff make this booking for the guest, at the desk or by phone:
   * the person placing it vouches for it, so it never waits for a vouch.
   */
  placedByStaff?: boolean
  req: PayloadRequest
  sessionIds: readonly string[]
  /**
   * Whether the event's waiver is accepted; a request without it is refused
   * where the event asks for one.
   */
  waiverAccepted: boolean
}

/**
 * A registration's terms, checked against the event before anything is
 * read under its lock: the sessions, the bed, the amount agreed and any
 * reason past the largest party.
 */
export type RegistrationTerms = {
  amountAgreed: number
  lodgingData: NonNullable<Registration['lodging']>
  pastLargest: ReturnType<typeof requireReasonPastLargestParty>
  selected: EventSession[]
}

/**
 * Runs the checks of `placeRegistration` that read nothing of who registers:
 * the waiver and its document, the names, the phone, the sessions, the bed's
 * nights, the party size and the price. Returns the terms they settle, for
 * `placeRegistration` to place without checking again.
 */
export const requireRegistrationTerms = async ({
  chosenAmount,
  customerId,
  event,
  guest,
  lodging,
  party,
  partyReason,
  placedByStaff,
  req,
  sessionIds,
  waiverAccepted,
}: RegistrationPlacementInput): Promise<RegistrationTerms> => {
  const askedWaiver = await resolveEventWaiver(req, event)
  if (askedWaiver && !waiverAccepted) {
    throw createRefusalError(
      400,
      'reservation.refusals.waiverNeeded',
      'The waiver must be accepted to register for this event.',
    )
  }
  // Where nothing is frozen yet, the first registration freezes the
  // waiver, which an event that names none, or a document with no
  // published text, refuses.
  if (askedWaiver) await requireWaiverText(req, event, askedWaiver)
  await assertPartyNamed(req, event, party)
  if (
    guest?.phone &&
    !normalizePhoneNumber(
      guest.phone,
      getReservationOptions(req.payload).country,
    )
  ) {
    throw createRefusalError(
      400,
      'reservation.refusals.phoneInvalid',
      'That phone number is not valid.',
    )
  }
  if (!customerId && !guest?.name) {
    // server-string: the walk-in endpoint refuses a nameless guest first
    throw new APIError('A registration needs a member or a named guest.', 400)
  }
  const selected = selectSessions(event, sessionIds)
  // Staff may still register someone for one that is over.
  if (!placedByStaff) assertSessionsNotOver(event, selected)
  const lodgingData = resolveLodging(
    event,
    selected,
    lodging,
    lodging?.requested
      ? await getEventTimezone(req.payload, event, req)
      : undefined,
  )
  const guestCount = party.length + 1
  const pastLargest = requireReasonPastLargestParty({
    event,
    guestCount,
    payload: req.payload,
    reason: partyReason,
    staff: Boolean(placedByStaff),
  })
  let amountAgreed: number
  try {
    amountAgreed = quoteBooking(event.pricing, {
      chosen: chosenAmount,
      guestCount,
      sessions: selected.length,
    })
  } catch (error) {
    if (error instanceof PricingError) throw createPricingRefusal(error)
    throw error
  }
  return { amountAgreed, lodgingData, pastLargest, selected }
}

/**
 * Places one registration for an event (a member's, or a hosted guest's that
 * staff book at the desk): confirmed when the party fits every selected
 * session's capacity, else waitlisted, or confirmed regardless when staff
 * override with a reason. A cancelled registration by the same member, or by a
 * visitor at the same address, is reopened rather than duplicated; an open one
 * refuses a second. A hosted guest has no account to hold one per event, so
 * each booking is its own.
 *
 * Runs in one transaction under the event's lock, so the count it reads is the
 * count it commits against; a confirmed registration that asked for a bed gets
 * its linked stay in the same transaction (`syncLinkedStay`), and no free room
 * refuses the registration. For a visitor, the bed is checked before their
 * address is looked up (`assertBedFree`), so "no room" answers a registered
 * address and a new one alike. The event's waiver, where it asks for one, must
 * be accepted (`setWaiverAcceptance`). The checks that read nothing under the
 * lock are `requireRegistrationTerms`, run here unless `terms` are given.
 */
export const placeRegistration = async (
  request: RegistrationPlacementInput & {
    /**
     * The request's terms, already checked by `requireRegistrationTerms`.
     */
    terms?: RegistrationTerms
  },
): Promise<Registration> => {
  const {
    customerId,
    declaredMethod,
    event,
    gender,
    donation,
    guest,
    locale,
    overrideReason,
    party,
    placedByStaff,
    req,
    sessionIds,
  } = request
  const { amountAgreed, lodgingData, pastLargest, selected } =
    request.terms ?? (await requireRegistrationTerms(request))
  return withTransaction(req, async () => {
    await lockEvent(req, event.id)
    // Read under the lock: an event cancelled since the caller read it has
    // had its registrations cancelled, and takes no more.
    await assertEventNotCancelled(req, event.id)

    const settlement = event.pricing?.settlement ?? 'on-arrival'
    const held = await getHeldSeats({ event, payload: req.payload, req })
    // A visitor's bed is checked before their address is looked up, so a
    // registered address is told "no room" as a new one is. What a reopened
    // registration paid is read after, so it counts here as nothing.
    if (
      !customerId &&
      !placedByStaff &&
      guest?.email &&
      canSeatPartyAtEvent(event, held, sessionIds, countSeats(event, party)) &&
      !isAwaitingVouch(event.pricing, {
        amountAgreed,
        amountPaid: 0,
        settlement,
      })
    ) {
      await assertBedFree({ event, lodging: lodgingData, party, req })
    }

    // A member holds one registration per event, and so does a visitor's
    // address; each hosted guest's booking is its own, and a cancelled one
    // is not reopened as the visitor's at the same address.
    const holder: null | Where = customerId
      ? { customer: { equals: customerId } }
      : !placedByStaff && guest?.email
        ? {
            and: [
              { 'guest.email': { equals: guest.email } },
              {
                or: [
                  { bookedBy: { exists: false } },
                  { status: { not_equals: 'cancelled' } },
                ],
              },
            ],
          }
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
    // A visitor at the address of an already registered member is that
    // member, signed out: their account would claim a second registration.
    const asMember =
      !customerId && !placedByStaff && guest?.email
        ? await req.payload.findOne({
            collection: REGISTRATIONS_SLUG,
            depth: 0,
            overrideAccess: true,
            req,
            select: {},
            where: {
              and: [
                { event: { equals: event.id } },
                { 'customer.email': { equals: guest.email } },
                { status: { not_equals: 'cancelled' } },
              ],
            },
          })
        : null
    const holding =
      previous && previous.status !== 'cancelled' ? previous : asMember
    // A visitor is not told that an address holds a registration: the
    // mailbox is sent it again, and the answer is the same as for a new one.
    if (holding && !customerId) throw new AlreadyRegisteredError(holding.id)
    if (holding) {
      throw createRefusalError(
        409,
        'reservation.refusals.alreadyRegistered',
        'You are already registered for this event. Cancel that registration to change it.',
      )
    }

    // A reopened registration keeps its payment entries, so what it paid
    // counts.
    const waits =
      !placedByStaff &&
      isAwaitingVouch(event.pricing, {
        amountAgreed,
        amountPaid: previous?.payment?.amountPaid ?? 0,
        settlement,
      })
    const status: RegistrationStatus = overrideReason
      ? 'confirmed'
      : !canSeatPartyAtEvent(event, held, sessionIds, countSeats(event, party))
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
        currency: getCurrency(event.pricing, req.payload),
        declaredMethod:
          amountAgreed > 0 && settlement === 'on-arrival'
            ? (declaredMethod ?? null)
            : null,
        donation: getAcceptedDonationAmount(donation, {
          amountAgreed,
          donationsWithBookings: getReservationOptions(req.payload)
            .donationsWithBookings,
          pricing: event.pricing,
        }),
        settlement: amountAgreed > 0 ? settlement : null,
        checkoutId: null,
        paymentId: null,
        processor: null,
      },
      // A reopened registration is reminded again, of its new place.
      reminderSentAt: null,
      reservation: null,
      sessions: snapshotSessions(selected),
      status,
      waiver: { accepted: true, locale: locale ?? null },
    }
    const placed = (
      previous
        ? await req.payload.update({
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
          })
        : await req.payload.create({
            collection: REGISTRATIONS_SLUG,
            context: {
              placingRegistration: true,
              skipRegistrationHooks: true,
            },
            data: data as never,
            overrideAccess: true,
            req: isolateObjectProperty(req, 'context'),
          })
    ) as Registration
    return placed
  })
}

/**
 * Returns whether registration is open for an event read as published in the
 * reader's language (`buildPublishedWhere`): not cancelled, within its window
 * (`isWithinRegistrationWindow`), and not already over.
 */
export const isRegistrationOpen = (event: Event): boolean =>
  !event.cancelled &&
  isWithinRegistrationWindow(event, Date.now()) &&
  (event.sessions ?? []).some(
    (session) => new Date(session.endTime).getTime() > Date.now(),
  )
