import {
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { refuse, withTransaction } from '@pravahaone/shared/payload'
import { dayInZone, instantInZone } from '@pravahaone/shared/zones'

import { eventNights } from '../lib/event-nights'
import {
  nightsBetween,
  PricingError,
  quote,
  type Pricing,
} from '../lib/pricing'
import { currencyOf, LONGEST_STAY_NIGHTS, reservationOptions } from '../options'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type {
  Event,
  EventSession,
  Reservation,
  Registration,
  StayType,
  User,
} from '../types'
import { pricingRefusal } from './pricing-refusal'
import { refusalKeyOf } from './refusal-key'
import { notifyBedNeeded, notifyStayRequested } from './stay-notifications'
import {
  assertRoomFree,
  holdStayInRoom,
  placeStay,
  resolveStayType,
} from './stay-placement'
import { eventTimeZone } from './time-zone'
import { ensureEventWaiverFrozen } from './waiver'

/**
 * When a night booked with an event turns over, on the location's clock:
 * a bed is held from noon of the first night's day to noon of the day of
 * departure, so a guest leaving that morning and one arriving that evening
 * meet neither end.
 */
const NIGHT_TURNS_AT = '12:00'

/**
 * The calendar day an instant falls on in a zone (`YYYY-MM-DD`). A date the
 * guest typed (`YYYY-MM-DD`) is its own day.
 */
const dayOf = (iso: string, timeZone?: null | string): string =>
  dayInZone(iso, timeZone)

/** What a registration asks for by way of a bed, as the request form sends it. */
export type LodgingRequest = {
  /** Arrival, an ISO date, when the event lets the guest extend the nights. */
  checkIn?: string
  /** Departure, an ISO date, when the event lets the guest extend the nights. */
  checkOut?: string
  /** The guest's amount per unit for the bed, on a sliding scale or a donation. */
  chosenAmount?: null | number
  requested: boolean
}

/**
 * Returns the nights an event's lodging covers for the sessions attended:
 * the days of {@link eventNights} on the clock of the event's location
 * (`timeZone`), held from noon to noon there (`NIGHT_TURNS_AT`). Under
 * `extendable` nights the guest's own dates stand when they enclose those;
 * under `fixed` they are ignored.
 */
export const lodgingNights = (
  event: Pick<Event, 'lodging'>,
  sessions: readonly Pick<EventSession, 'endTime' | 'startTime'>[],
  request: Pick<LodgingRequest, 'checkIn' | 'checkOut'> = {},
  timeZone?: null | string,
): { checkIn: string; checkOut: string } => {
  const { checkIn: fixedIn, checkOut: fixedOut } = eventNights(
    sessions,
    timeZone,
  )

  let checkIn = fixedIn
  let checkOut = fixedOut
  if (event.lodging?.nights === 'extendable') {
    if (request.checkIn) {
      const askedIn = dayOf(request.checkIn)
      if (askedIn > fixedIn) {
        throw refuse(
          400,
          'reservation.refusals.checkInAfterFirstSession',
          'Check-in must be no later than the day of the first session attended.',
        )
      }
      checkIn = askedIn
    }
    if (request.checkOut) {
      const askedOut = dayOf(request.checkOut)
      if (askedOut < fixedOut) {
        throw refuse(
          400,
          'reservation.refusals.checkOutBeforeLastSession',
          'Check-out must be no earlier than the day after the last session attended.',
        )
      }
      checkOut = askedOut
    }
  }
  return {
    checkIn: instantInZone(checkIn, NIGHT_TURNS_AT, timeZone).toISOString(),
    checkOut: instantInZone(checkOut, NIGHT_TURNS_AT, timeZone).toISOString(),
  }
}

/**
 * Returns whether a value is a calendar day as a guest types it (`YYYY-MM-DD`)
 * and a real one.
 */
const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)

/**
 * Returns a guest's own dates for extendable nights: each a calendar day, and
 * the arrival not before today in the location's time zone. With fixed nights
 * they are not read.
 */
const guestDays = (
  event: Pick<Event, 'lodging'>,
  request: Pick<LodgingRequest, 'checkIn' | 'checkOut'>,
  timeZone?: null | string,
): Pick<LodgingRequest, 'checkIn' | 'checkOut'> => {
  if (event.lodging?.nights !== 'extendable') return {}
  for (const day of [request.checkIn, request.checkOut]) {
    if (day !== undefined && (typeof day !== 'string' || !isDay(day))) {
      throw refuse(
        400,
        'reservation.refusals.lodgingNeeded',
        'This event includes a stay; lodging is required.',
      )
    }
  }
  if (
    request.checkIn &&
    request.checkIn < dayOf(new Date().toISOString(), timeZone)
  ) {
    throw refuse(
      400,
      'reservation.refusals.checkInPast',
      'Check-in cannot be in the past.',
    )
  }
  return request
}

/**
 * Returns the lodging a registration records, checked against the event's
 * offer: nothing when the event offers none, a bed when it requires one, the
 * guest's choice when it is optional. The nights are counted in the time zone
 * of the event's location (`timeZone`).
 */
export const lodgingFor = (
  event: Pick<Event, 'lodging'>,
  sessions: readonly Pick<EventSession, 'endTime' | 'startTime'>[],
  request: LodgingRequest | undefined,
  timeZone?: null | string,
): NonNullable<Registration['lodging']> => {
  const offer = event.lodging?.offer ?? 'none'
  if (offer === 'none') return { requested: false }
  if (offer === 'required' && !request?.requested) {
    throw refuse(
      400,
      'reservation.refusals.lodgingNeeded',
      'This event includes a stay; lodging is required.',
    )
  }
  if (!request?.requested) return { requested: false }
  const nights = lodgingNights(
    event,
    sessions,
    guestDays(event, request, timeZone),
    timeZone,
  )
  // At most as long as a stay booked on its own, or the event's own nights.
  const own = lodgingNights(event, sessions, {}, timeZone)
  const longest = Math.max(
    LONGEST_STAY_NIGHTS,
    nightsBetween(own.checkIn, own.checkOut),
  )
  if (nightsBetween(nights.checkIn, nights.checkOut) > longest) {
    throw refuse(
      400,
      'reservation.refusals.stayTooLong',
      `A stay can be booked for up to ${longest} nights.`,
      { nights: longest },
    )
  }
  return {
    chosenAmount:
      typeof request.chosenAmount === 'number' ? request.chosenAmount : null,
    requested: true,
    ...nights,
  }
}

/** Returns the party members who stay: those marked as needing a bed. */
const stayingParty = (registration: Pick<Registration, 'party'>) =>
  (registration.party ?? [])
    .filter((member) => member.needsBed)
    .map(({ ageGroup, gender, name }) => ({
      ageGroup,
      gender,
      name: name ?? undefined,
    }))

/**
 * Returns the price of a bed booked with an event: the event's own lodging
 * price when set, else the stay type's.
 */
export const lodgingPricing = (
  event: Pick<Event, 'lodging'>,
  stayType: Pick<StayType, 'pricing'>,
): null | Pricing | undefined =>
  event.lodging?.pricing?.mode && event.lodging.pricing.mode !== 'inherit'
    ? event.lodging.pricing
    : stayType.pricing

/**
 * Returns the amount a linked stay agrees to: the lodging price for the staying
 * party over the nights, with the guest's chosen amount where the mode asks for
 * one.
 */
const quoteLinkedStay = (
  event: Pick<Event, 'lodging'>,
  stayType: Pick<StayType, 'pricing'>,
  registration: Pick<Registration, 'lodging' | 'party'>,
): { amountAgreed: number; pricing: null | Pricing | undefined } => {
  const pricing = lodgingPricing(event, stayType)
  const nights =
    registration.lodging?.checkIn && registration.lodging.checkOut
      ? nightsBetween(
          registration.lodging.checkIn,
          registration.lodging.checkOut,
        )
      : 1
  const guestCount = stayingParty(registration).length + 1
  try {
    return {
      amountAgreed: quote(pricing, {
        chosen: registration.lodging?.chosenAmount,
        guestCount,
        nights,
      }),
      pricing,
    }
  } catch (error) {
    if (error instanceof PricingError) throw pricingRefusal(error)
    throw error
  }
}

/**
 * Returns whether a registration for `event` can come with a bed: the app
 * offers stays (`stays`), the event offers lodging, and it is held at a
 * location, whose rooms the bed is in.
 */
export const hasBookableBed = (
  payload: Payload,
  event: Pick<Event, 'location' | 'lodging'>,
): boolean =>
  reservationOptions(payload).stays &&
  (event.lodging?.offer ?? 'none') !== 'none' &&
  idOf(event.location) !== undefined

/**
 * Refuses, before the registration is placed, what booking its bed
 * (`ensureLinkedStay`) would refuse: no active stay type, a price the
 * guest's amount does not meet, a location with no rooms, or no room free
 * for the staying party over the nights. Takes no lock and writes nothing.
 */
export const assertBedFree = async ({
  event,
  lodging,
  party,
  req,
}: {
  event: Event
  lodging: NonNullable<Registration['lodging']>
  party: Registration['party']
  req: PayloadRequest
}): Promise<void> => {
  if (!hasBookableBed(req.payload, event)) return
  if (!lodging.requested || !lodging.checkIn || !lodging.checkOut) return
  const stayType = await resolveStayType(
    req,
    (event.lodging?.stayTypes ?? []).map((type) => idOf(type)),
  )
  quoteLinkedStay(event, stayType, { lodging, party })
  await assertRoomFree({
    endTime: lodging.checkOut,
    guestCount: stayingParty({ party }).length + 1,
    locationId: idOf(event.location)!,
    req,
    startTime: lodging.checkIn,
    stayTypeId: stayType.id,
  })
}

/**
 * Ensures a confirmed registration that asked for a bed has its stay, created
 * once: a pending stay at the event's location for the registration's nights,
 * the staying party copied, `purpose: 'event-attendance'`, and the two pointing
 * at each other. Runs in the caller's transaction; with no free room it throws
 * 409 and creates nothing. Does nothing for a registration that did not ask, is
 * not confirmed, or already has its stay. The guest and the coordinators are
 * told once the stay exists, unless `announce` is false, for a caller that
 * tells them after its own commit (`announceLinkedStay`).
 */
export const ensureLinkedStay = async ({
  announce = true,
  event,
  req,
  registration,
}: {
  announce?: boolean
  event: Event
  req: PayloadRequest
  registration: Registration
}): Promise<Reservation | null> => {
  if (!registration.lodging?.requested || registration.status !== 'confirmed')
    return null
  if (registration.reservation) return null
  if (!registration.lodging.checkIn || !registration.lodging.checkOut)
    return null

  const customerId = idOf(registration.customer)
  const hosted = !customerId
  const locationId = idOf(event.location)
  // A bed is a room at a location; an event held only at a venue has none.
  if (locationId === undefined) return null
  const stayType = await resolveStayType(
    req,
    (event.lodging?.stayTypes ?? []).map((type) => idOf(type)),
  )

  const { amountAgreed, pricing } = quoteLinkedStay(
    event,
    stayType,
    registration,
  )
  // A bed booked with an event is under the event's waiver, already frozen by
  // the registration, or none where the event asks for none.
  const waiverSnapshot = await ensureEventWaiverFrozen(req, event)
  const stay = await placeStay({
    // The stay's checks (the member's ownership, the booking window, a
    // guest's details) are for a stay booked on its own; this one follows
    // the registration, placed under the room lock, and sets the flag itself
    // rather than inheriting it from whichever write confirmed it.
    context: { skipReservationHooks: true },
    data: {
      // A hosted registration's bed is a hosted stay: the guest copied,
      // the member absent.
      ...(hosted
        ? {
            bookedBy: idOf(registration.bookedBy),
            guest: registration.guest,
          }
        : { customer: customerId }),
      gender: registration.gender ?? null,
      party: stayingParty(registration),
      payment: {
        amountAgreed,
        currency: currencyOf(pricing, req.payload),
        // The bed is paid the way the registration said it would be.
        declaredMethod:
          amountAgreed > 0 &&
          (pricing?.settlement ?? 'on-arrival') === 'on-arrival'
            ? (registration.payment?.declaredMethod ?? null)
            : null,
        settlement:
          amountAgreed > 0 ? (pricing?.settlement ?? 'on-arrival') : null,
      },
      purpose: 'event-attendance',
      registration: registration.id,
      // The event's waiver, accepted with the registration, covers the bed.
      waiverAccepted: Boolean(registration.waiver?.accepted),
    },
    endTime: registration.lodging.checkOut,
    locationId,
    req,
    startTime: registration.lodging.checkIn,
    stayTypeId: stayType.id,
    waiverSnapshotId: waiverSnapshot?.id ?? null,
  })

  await req.payload.update({
    collection: REGISTRATIONS_SLUG,
    id: registration.id,
    context: { skipLinkedStay: true, skipRegistrationHooks: true },
    data: { reservation: stay.id } as never,
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })

  if (announce) await announceLinkedStay({ event, req, registration, stay })
  return stay
}

/**
 * Announces a new linked stay: a member gets an acknowledgment and the
 * coordinators a review request; a hosted guest is emailed only when the stay
 * is confirmed, so only the coordinators are told here.
 */
const announceLinkedStay = async ({
  event,
  req,
  registration,
  stay,
}: {
  event: Event
  req: PayloadRequest
  registration: Registration
  stay: Reservation
}): Promise<void> => {
  const customerId = idOf(registration.customer)
  const guest = customerId
    ? // Read as the plugin's type: an app with no generated types gets the
      // fallback rather than Payload's untyped document.
      ((await req.payload.findByID({
        collection: reservationOptions(req.payload).slugs.users,
        id: customerId,
        depth: 0,
        overrideAccess: true,
        req,
      })) as User)
    : {
        email: null,
        name: registration.guest?.name ?? null,
        preferredLocale: null,
      }
  await notifyStayRequested({
    guest,
    // A stay was placed, so the event is at a location.
    locationId: idOf(event.location)!,
    payload: req.payload,
    req,
    reservation: stay,
  })
}

/** The job that books the bed of a registration confirmed after its own request. */
export const LINKED_STAY_TASK = 'reservationBookLinkedStay'

/**
 * Queue the bed of a registration confirmed some other way than its own
 * request (a promotion, a vouch, an approval, a hand edit in the admin).
 * Queued with `req`, so the job commits with the write that confirmed it
 * and runs after; that write never fails on someone else's room.
 */
export const queueLinkedStay = async ({
  req,
  registration,
}: {
  req: PayloadRequest
  registration: Pick<Registration, 'id'>
}): Promise<void> => {
  await req.payload.jobs.queue({
    input: { registration: String(registration.id) },
    overrideAccess: true,
    req,
    task: LINKED_STAY_TASK,
  } as never)
}

/**
 * Books the queued bed (`queueLinkedStay`) in its own transaction under the
 * room lock. The registration is read again: one cancelled, changed or already
 * given a stay since it was queued is left alone. When no room is free, or the
 * location has none, it stands without a bed and the location's coordinators
 * are told to find one; any other failure is thrown, for the job to retry.
 */
export const bookLinkedStay = async ({
  id,
  req,
}: {
  id: number | string
  req: PayloadRequest
}): Promise<'booked' | 'no-room' | 'skipped'> => {
  const registration = (await req.payload
    .findByID({
      collection: REGISTRATIONS_SLUG,
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as null | Registration
  if (
    registration?.status !== 'confirmed' ||
    !registration.lodging?.requested ||
    registration.reservation
  ) {
    return 'skipped'
  }
  const eventId = idOf(registration.event)
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    id: eventId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Event

  let stay: null | Reservation
  try {
    stay = await withTransaction(req, () =>
      ensureLinkedStay({ announce: false, event, req, registration }),
    )
  } catch (error) {
    const key = refusalKeyOf(error)
    if (
      key !== 'reservation.refusals.noRoom' &&
      key !== 'reservation.refusals.notSetUp'
    ) {
      throw error
    }
    req.payload.logger.warn({
      msg: 'reservation: a confirmed registration asked for a bed and none is free; it stands without one',
      registrationId: String(registration.id),
    })
    await notifyBedNeeded({
      eventTitle: event.title,
      guestName: await guestNameOf(req, registration),
      // No room is free there, so the event is at a location.
      locationId: idOf(event.location)!,
      payload: req.payload,
      req,
      registrationId: registration.id,
    })
    return 'no-room'
  }
  if (!stay) return 'skipped'
  await announceLinkedStay({ event, req, registration, stay })
  return 'booked'
}

/** Returns the registration's guest's name, as a staff notice gives it. */
const guestNameOf = async (
  req: PayloadRequest,
  registration: Registration,
): Promise<string> => {
  const customerId = idOf(registration.customer)
  if (!customerId) return registration.guest?.name || 'a guest'
  const member = (await req.payload
    .findByID({
      collection: reservationOptions(req.payload).slugs.users,
      id: customerId,
      depth: 0,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as null | User
  return member?.name || member?.email || 'a member'
}

/**
 * Cancels the registration's linked stay, when it has one that is not already
 * over.
 */
export const cancelLinkedStay = async ({
  req,
  registration,
}: {
  req: PayloadRequest
  registration: Pick<Registration, 'reservation'>
}): Promise<void> => {
  if (!registration.reservation) return
  const stayId =
    typeof registration.reservation === 'object'
      ? registration.reservation.id
      : registration.reservation
  const stay = (await req.payload.findByID({
    collection: RESERVATIONS_SLUG,
    id: stayId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as null | Reservation
  if (!stay || stay.status === 'cancelled' || stay.status === 'completed') {
    return
  }
  await req.payload.update({
    collection: RESERVATIONS_SLUG,
    id: stayId,
    // The registration's own email and staff notice cover the stay.
    context: { cancelledWithRegistration: true, skipReservationHooks: true },
    data: { status: 'cancelled' },
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
}

/**
 * Keep the linked stay's party in step with the registration's; a party
 * that no longer fits the room's beds refuses the change (`holdStayInRoom`).
 */
export const syncLinkedStayParty = async ({
  req,
  registration,
}: {
  req: PayloadRequest
  registration: Pick<Registration, 'party' | 'reservation'>
}): Promise<void> => {
  if (!registration.reservation) return
  const stayId =
    typeof registration.reservation === 'object'
      ? registration.reservation.id
      : registration.reservation
  const party = stayingParty(registration)
  const stay = (await req.payload.findByID({
    collection: RESERVATIONS_SLUG,
    depth: 0,
    id: stayId,
    overrideAccess: true,
    req,
  })) as Reservation
  // A party that grows is held to the room's beds, as a member's own is.
  if (party.length + 1 > (stay.guestCount ?? 1)) {
    await holdStayInRoom({ guestCount: party.length + 1, req, stay })
  }
  await req.payload.update({
    collection: RESERVATIONS_SLUG,
    id: stayId,
    context: { skipReservationHooks: true },
    data: { party },
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
}

/**
 * Move a registration's nights, and its linked stay's, to the sessions it
 * now attends: the nights are worked out again from them
 * (`lodgingNights`), a guest's own wider dates kept where they still
 * enclose them; the stay is held to its room's beds for the new nights,
 * and quoted again where nothing has been paid for it. Nothing is written
 * when the nights have not moved. Refuses with 409 when the room is not
 * free for them, for the caller to undo or to tell the coordinators.
 * Answers whether the nights moved.
 */
export const syncLinkedStayNights = async ({
  event,
  req,
  registration,
}: {
  event: Event
  req: PayloadRequest
  registration: Pick<
    Registration,
    'id' | 'lodging' | 'party' | 'reservation' | 'sessions'
  >
}): Promise<boolean> => {
  const lodging = registration.lodging
  if (!lodging?.requested || !lodging.checkIn || !lodging.checkOut) return false
  const zone = await eventTimeZone(req.payload, event, req)
  const sessions = registration.sessions ?? []
  if (sessions.length === 0) return false
  let nights: { checkIn: string; checkOut: string }
  try {
    nights = lodgingNights(
      event,
      sessions,
      {
        checkIn: dayOf(lodging.checkIn, zone),
        checkOut: dayOf(lodging.checkOut, zone),
      },
      zone,
    )
  } catch {
    // The guest's own dates no longer include the sessions, so use theirs.
    nights = lodgingNights(event, sessions, {}, zone)
  }
  if (
    Date.parse(nights.checkIn) === Date.parse(lodging.checkIn) &&
    Date.parse(nights.checkOut) === Date.parse(lodging.checkOut)
  )
    return false

  const stayId = idOf(registration.reservation)
  if (stayId !== undefined) {
    const stay = (await req.payload.findByID({
      collection: RESERVATIONS_SLUG,
      depth: 0,
      id: stayId,
      overrideAccess: true,
      req,
    })) as Reservation
    const moved = {
      ...stay,
      endTime: nights.checkOut,
      startTime: nights.checkIn,
    }
    await holdStayInRoom({ guestCount: stay.guestCount ?? 1, req, stay: moved })
    const paid =
      (stay.payment?.amountPaid ?? 0) > 0 ||
      Boolean(stay.payment?.processingPaymentId) ||
      Boolean(stay.freeStay)
    // A price that cannot be quoted again (its chosen amount since changed)
    // keeps the amount agreed, for staff to revisit.
    let amountAgreed: null | number = null
    if (!paid) {
      const stayType = await resolveStayType(req, [idOf(stay.service)!])
      try {
        amountAgreed = quoteLinkedStay(event, stayType, {
          lodging: { ...lodging, ...nights },
          party: registration.party,
        }).amountAgreed
      } catch {
        amountAgreed = null
      }
    }
    await req.payload.update({
      collection: RESERVATIONS_SLUG,
      id: stayId,
      context: { skipReservationHooks: true },
      data: {
        endTime: nights.checkOut,
        startTime: nights.checkIn,
        ...(amountAgreed === null ? {} : { payment: { amountAgreed } }),
      },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
  }
  await req.payload.update({
    collection: REGISTRATIONS_SLUG,
    id: registration.id,
    context: { skipLinkedStay: true, skipRegistrationHooks: true },
    data: { lodging: { ...lodging, ...nights } } as never,
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
  return true
}
