import {
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { createRefusalError, withTransaction } from '@pravahaone/shared/payload'
import { getDayInZone, getInstantInZone } from '@pravahaone/shared/zones'

import { getEventDays, getEventNights } from '../lib/get-event-nights'
import {
  countNights,
  PricingError,
  quoteBooking,
  type Pricing,
} from '../lib/pricing'
import {
  getCurrency,
  LONGEST_STAY_NIGHTS,
  getReservationOptions,
} from '../options'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type {
  Event,
  EventSession,
  Reservation,
  Registration,
  StayType,
  User,
} from '../types'
import { createPricingRefusal } from './create-pricing-refusal'
import { getRefusalKey } from './refusal-key'
import {
  sendBedNeededNotice,
  sendStayRequestedEmails,
} from './stay-notifications'
import {
  assertRoomFree,
  assertStayFitsRoom,
  placeStay,
  resolveStayType,
} from './stay-placement'
import { getEventTimezone } from './time-zone'
import { ensureEventWaiverFrozen } from './waiver'

/**
 * The time a night booked with an event changes over, in the location's time
 * zone: a bed is held from noon of the first night's day to noon of the
 * departure day, so a guest leaving that morning and one arriving that evening
 * do not overlap.
 */
const NIGHT_TURNS_AT = '12:00'

/**
 * Returns the calendar day an instant falls on in a zone (`YYYY-MM-DD`). A date
 * the guest typed (`YYYY-MM-DD`) is its own day.
 */
const getDay = (iso: string, timeZone?: null | string): string =>
  getDayInZone(iso, timeZone)

/**
 * What a registration asks for by way of a bed, as the request form sends it.
 */
export type LodgingRequest = {
  /** Arrival, an ISO date, when the event lets the guest change the dates. */
  checkIn?: string
  /** Departure, an ISO date, when the event lets the guest change the dates. */
  checkOut?: string
  /** The guest's amount per unit for the bed, on a sliding scale. */
  chosenAmount?: null | number
  requested: boolean
}

/**
 * Returns the nights an event's lodging covers for the sessions attended: the
 * days of {@link getEventNights} in the time zone of the event's location
 * (`timeZone`), held from noon to noon there (`NIGHT_TURNS_AT`). When `nights`
 * is `'extendable'` the guest's own dates stand in their place, earlier,
 * later or shorter, as long as the stay is a night at least and shares a day
 * with the sessions; when it is `'fixed'` they are ignored.
 */
export const getLodgingNights = (
  event: Pick<Event, 'lodging'>,
  sessions: readonly Pick<EventSession, 'endTime' | 'startTime'>[],
  request: Pick<LodgingRequest, 'checkIn' | 'checkOut'> = {},
  timeZone?: null | string,
): { checkIn: string; checkOut: string } => {
  let { checkIn, checkOut } = getEventNights(
    sessions,
    timeZone,
    event.lodging?.lastNight,
  )
  if (
    event.lodging?.nights === 'extendable' &&
    (request.checkIn || request.checkOut)
  ) {
    if (request.checkIn) checkIn = getDay(request.checkIn)
    if (request.checkOut) checkOut = getDay(request.checkOut)
    if (checkOut <= checkIn) {
      throw createRefusalError(
        400,
        'reservation.refusals.checkOutBeforeCheckIn',
        'Check-out must be after check-in.',
      )
    }
    // The bed is booked with the event, at the event's price for it.
    const { first, last } = getEventDays(sessions, timeZone)
    if (checkIn > last || checkOut < first) {
      throw createRefusalError(
        400,
        'reservation.refusals.stayOutsideEvent',
        'The stay cannot end before the first session or start after the last one.',
      )
    }
  }
  return {
    checkIn: getInstantInZone(checkIn, NIGHT_TURNS_AT, timeZone).toISOString(),
    checkOut: getInstantInZone(
      checkOut,
      NIGHT_TURNS_AT,
      timeZone,
    ).toISOString(),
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
 * Returns a guest's own dates where the event lets them change the nights:
 * each a calendar day, and the arrival not before today in the location's time
 * zone. With fixed nights they are not read.
 */
const guestDays = (
  event: Pick<Event, 'lodging'>,
  request: Pick<LodgingRequest, 'checkIn' | 'checkOut'>,
  timeZone?: null | string,
): Pick<LodgingRequest, 'checkIn' | 'checkOut'> => {
  if (event.lodging?.nights !== 'extendable') return {}
  for (const day of [request.checkIn, request.checkOut]) {
    if (day !== undefined && (typeof day !== 'string' || !isDay(day))) {
      throw createRefusalError(
        400,
        'reservation.refusals.lodgingNeeded',
        'This event includes a stay; lodging is required.',
      )
    }
  }
  if (
    request.checkIn &&
    request.checkIn < getDay(new Date().toISOString(), timeZone)
  ) {
    throw createRefusalError(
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
export const resolveLodging = (
  event: Pick<Event, 'lodging'>,
  sessions: readonly Pick<EventSession, 'endTime' | 'startTime'>[],
  request: LodgingRequest | undefined,
  timeZone?: null | string,
): NonNullable<Registration['lodging']> => {
  const offer = event.lodging?.offer ?? 'none'
  if (offer === 'none') return { requested: false }
  if (offer === 'required' && !request?.requested) {
    throw createRefusalError(
      400,
      'reservation.refusals.lodgingNeeded',
      'This event includes a stay; lodging is required.',
    )
  }
  if (!request?.requested) return { requested: false }
  const nights = getLodgingNights(
    event,
    sessions,
    guestDays(event, request, timeZone),
    timeZone,
  )
  // At most as long as a stay booked on its own, or the event's own nights.
  const own = getLodgingNights(event, sessions, {}, timeZone)
  const longest = Math.max(
    LONGEST_STAY_NIGHTS,
    countNights(own.checkIn, own.checkOut, timeZone),
  )
  if (countNights(nights.checkIn, nights.checkOut, timeZone) > longest) {
    throw createRefusalError(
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
export const getLodgingPricing = (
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
  timeZone: string,
): { amountAgreed: number; pricing: null | Pricing | undefined } => {
  const pricing = getLodgingPricing(event, stayType)
  const nights =
    registration.lodging?.checkIn && registration.lodging.checkOut
      ? countNights(
          registration.lodging.checkIn,
          registration.lodging.checkOut,
          timeZone,
        )
      : 1
  const guestCount = stayingParty(registration).length + 1
  try {
    return {
      amountAgreed: quoteBooking(pricing, {
        chosen: registration.lodging?.chosenAmount,
        guestCount,
        nights,
      }),
      pricing,
    }
  } catch (error) {
    if (error instanceof PricingError) throw createPricingRefusal(error)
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
  getReservationOptions(payload).stays &&
  (event.lodging?.offer ?? 'none') !== 'none' &&
  getId(event.location) !== undefined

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
    (event.lodging?.stayTypes ?? []).map((type) => getId(type)),
  )
  quoteLinkedStay(
    event,
    stayType,
    { lodging, party },
    await getEventTimezone(req.payload, event, req),
  )
  await assertRoomFree({
    endTime: lodging.checkOut,
    guestCount: stayingParty({ party }).length + 1,
    locationId: getId(event.location)!,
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

  const customerId = getId(registration.customer)
  const hosted = !customerId
  const locationId = getId(event.location)
  // A bed is a room at a location; an event held only at a venue has none.
  if (locationId === undefined) return null
  const stayType = await resolveStayType(
    req,
    (event.lodging?.stayTypes ?? []).map((type) => getId(type)),
  )

  const { amountAgreed, pricing } = quoteLinkedStay(
    event,
    stayType,
    registration,
    await getEventTimezone(req.payload, event, req),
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
            bookedBy: getId(registration.bookedBy),
            guest: registration.guest,
          }
        : { customer: customerId }),
      gender: registration.gender ?? null,
      party: stayingParty(registration),
      payment: {
        amountAgreed,
        currency: getCurrency(pricing, req.payload),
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
  const customerId = getId(registration.customer)
  const guest = customerId
    ? // Read as the plugin's type: an app with no generated types gets the
      // fallback rather than Payload's untyped document.
      ((await req.payload.findByID({
        collection: getReservationOptions(req.payload).slugMap.users,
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
  await sendStayRequestedEmails({
    guest,
    // A stay was placed, so the event is at a location.
    locationId: getId(event.location)!,
    payload: req.payload,
    req,
    reservation: stay,
  })
}

/**
 * The slug of the task that books the bed of a registration confirmed other
 * than by its own request.
 */
export const BOOK_LINKED_STAY_TASK = 'reservationBookLinkedStay'

/**
 * Queues the bed of a registration confirmed other than by its own request (a
 * promotion, a vouch, an approval, an edit in the admin panel). Queued with
 * `req`, so the job commits with the write that confirmed it and runs after;
 * that write never fails on someone else's room.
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
    task: BOOK_LINKED_STAY_TASK,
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
  const eventId = getId(registration.event)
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
    const key = getRefusalKey(error)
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
    await sendBedNeededNotice({
      eventTitle: event.title,
      guestName: await getStoredGuestName(req, registration),
      // No room is free there, so the event is at a location.
      locationId: getId(event.location)!,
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
export const getStoredGuestName = async (
  req: PayloadRequest,
  registration: Registration,
): Promise<string> => {
  const customerId = getId(registration.customer)
  if (!customerId) return registration.guest?.name || 'a guest'
  const member = (await req.payload
    .findByID({
      collection: getReservationOptions(req.payload).slugMap.users,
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
 * Syncs the linked stay's party with the registration's; a party that no longer
 * fits the room's beds refuses the change (`assertStayFitsRoom`).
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
    await assertStayFitsRoom({ guestCount: party.length + 1, req, stay })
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

/** Returns whether a stay is there on a day of the sessions, as a booking asks. */
const sharesDay = (
  { checkIn, checkOut }: { checkIn: string; checkOut: string },
  sessions: readonly Pick<EventSession, 'endTime' | 'startTime'>[],
  timeZone?: null | string,
): boolean => {
  const { first, last } = getEventDays(sessions, timeZone)
  return (
    getDay(checkIn, timeZone) <= last && getDay(checkOut, timeZone) >= first
  )
}

/**
 * Returns the nights a bed moves to when the sessions it was booked with
 * change, or null where it stays as it is. The bed follows only while it is
 * still on the event's own nights for the sessions as they were (`previous`,
 * read in `previousZone` after a correction of the zone): dates the guest
 * chose, staff changed on the stay, or booked under another `lastNight` are
 * kept. Throws 409 where such dates shared a day with the sessions and share
 * none now, for the caller to refuse the change or to tell the coordinators.
 */
export const getFollowingNights = ({
  event,
  held,
  previous,
  previousZone,
  sessions,
  timeZone,
}: {
  event: Pick<Event, 'lodging'>
  /** Where the bed is now. */
  held: { checkIn: string; checkOut: string }
  /** The sessions attended before, at their times then. */
  previous: readonly Pick<EventSession, 'endTime' | 'startTime'>[]
  /** The zone those were written in, where it has changed since. */
  previousZone?: null | string
  sessions: readonly Pick<EventSession, 'endTime' | 'startTime'>[]
  timeZone?: null | string
}): null | { checkIn: string; checkOut: string } => {
  if (sessions.length === 0 || previous.length === 0) return null
  const before = previousZone ?? timeZone
  const own = getLodgingNights(event, previous, {}, before)
  if (
    getDay(held.checkIn, before) !== getDay(own.checkIn, before) ||
    getDay(held.checkOut, before) !== getDay(own.checkOut, before)
  ) {
    if (
      sharesDay(held, previous, before) &&
      !sharesDay(held, sessions, timeZone)
    ) {
      throw createRefusalError(
        409,
        'reservation.refusals.stayOutsideEvent',
        'The stay cannot end before the first session or start after the last one.',
      )
    }
    return null
  }
  const nights = getLodgingNights(event, sessions, {}, timeZone)
  return Date.parse(nights.checkIn) === Date.parse(held.checkIn) &&
    Date.parse(nights.checkOut) === Date.parse(held.checkOut)
    ? null
    : nights
}

/**
 * Syncs a registration's nights, and its linked stay's, with the sessions it
 * now attends, and returns whether they moved (`getFollowingNights`). A stay
 * that follows is held to its room's beds for the new nights, and quoted
 * again where nothing has been paid for it. Nothing is written when the
 * nights do not move. Throws 409 when the room is not free for them, or when
 * a stay on other dates no longer shares a day with the sessions, for the
 * caller to undo or to tell the coordinators.
 */
export const syncLinkedStayNights = async ({
  event,
  previous,
  previousZone,
  req,
  registration,
}: {
  event: Event
  previous: readonly Pick<EventSession, 'endTime' | 'startTime'>[]
  previousZone?: null | string
  req: PayloadRequest
  registration: Pick<
    Registration,
    'id' | 'lodging' | 'party' | 'reservation' | 'sessions'
  >
}): Promise<boolean> => {
  const lodging = registration.lodging
  if (!lodging?.requested || !lodging.checkIn || !lodging.checkOut) return false
  const zone = await getEventTimezone(req.payload, event, req)
  const stayId = getId(registration.reservation)
  const stay =
    stayId === undefined
      ? null
      : ((await req.payload.findByID({
          collection: RESERVATIONS_SLUG,
          depth: 0,
          id: stayId,
          overrideAccess: true,
          req,
        })) as Reservation)
  const nights = getFollowingNights({
    event,
    // The stay's own dates, which staff may have changed.
    held: {
      checkIn: stay?.startTime ?? lodging.checkIn,
      checkOut: stay?.endTime ?? lodging.checkOut,
    },
    previous,
    previousZone,
    sessions: registration.sessions ?? [],
    timeZone: zone,
  })
  if (!nights) return false

  if (stay) {
    const moved = {
      ...stay,
      endTime: nights.checkOut,
      startTime: nights.checkIn,
    }
    await assertStayFitsRoom({
      guestCount: stay.guestCount ?? 1,
      req,
      stay: moved,
    })
    const paid =
      (stay.payment?.amountPaid ?? 0) > 0 ||
      Boolean(stay.payment?.processingPaymentId) ||
      Boolean(stay.freeStay)
    // A price that cannot be quoted again (its chosen amount since changed)
    // keeps the amount agreed, for staff to revisit.
    let amountAgreed: null | number = null
    if (!paid) {
      const stayType = await resolveStayType(req, [getId(stay.service)!])
      try {
        amountAgreed = quoteLinkedStay(
          event,
          stayType,
          { lodging: { ...lodging, ...nights }, party: registration.party },
          zone,
        ).amountAgreed
      } catch {
        amountAgreed = null
      }
    }
    await req.payload.update({
      collection: RESERVATIONS_SLUG,
      id: stay.id,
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
