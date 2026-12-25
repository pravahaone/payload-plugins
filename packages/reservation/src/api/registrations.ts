import type { CounterPaymentMethod } from '@pravahaone/payload-payment/lib'
import {
  fetchDocuments,
  fetchJson,
  postJson,
  type Outcome,
} from '@pravahaone/shared'

import type { CheckInRegistration } from '../lib/check-in'
import type { GuestSuggestion } from '../lib/guest-suggestions'
import type { Pricing } from '../lib/pricing'
import { isWithinRegistrationWindow } from '../lib/registration-window'
import type { SessionDays } from '../lib/session-days'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { BookingPayment, PartyMember, PartyMemberInput } from './stays'

/** A session of an event, as a registration chooses it. */
type EventSession = SessionDays & {
  /** None where the event takes no registrations. */
  capacity: null | number
  endTime: string
  id: string
  label?: string
  startTime: string
}

/** An event open to registration, at depth 1: what the form offers. */
export type OpenEvent = {
  attendance: 'any-sessions' | 'one-session' | 'whole-event'
  registrationClosesAt?: null | string
  registrationOpensAt?: null | string
  id: number | string
  /** The event's location, whose time zone its sessions and nights are in. */
  location?: { id: number | string; name: string; timezone?: null | string }
  lodging?: {
    /** Whether the bed covers the night after the last day (`getEventNights`). */
    lastNight?: 'after' | 'before' | null
    nights?: 'extendable' | 'fixed'
    offer?: 'none' | 'optional' | 'required'
    pricing?: null | Pricing
    stayTypes?: null | (number | string | { id: number | string })[]
  }
  /**
   * What the event asks of each person in a party; names are also asked
   * where it has a waiver or lodging.
   */
  party?: null | { askNames?: boolean | null; countMinors?: boolean | null }
  pricing?: null | Pricing
  sessions: EventSession[]
  title: string
  /**
   * The waiver a registration accepts, the event's own or its location's;
   * none when it asks for none.
   */
  askedWaiver?:
    | null
    | number
    | string
    | { id: number | string; slug?: string; title?: string }
}

/** A registration as the account's list reads it, at depth 2. */
export type RegistrationRow = {
  checkInCode?: null | string
  endTime: string
  /** The event, with the location whose time zone its times are in. */
  event?: {
    id: number | string
    location?:
      | null
      | number
      | string
      | { id: number | string; timezone?: null | string }
    /** When registration closes, and its switch (`hasRegistrationClosed`). */
    registrationClosesAt?: null | string
    registrationOpen?: boolean | null
    title: string
  }
  guestCount: number
  id: number | string
  lodging?: { requested?: boolean } | null
  party?: null | PartyMember[]
  payment?: BookingPayment | null
  reservation?: null | number | string | { id: number | string; status: string }
  sessions?: null | (SessionDays & { session: string; startTime: string })[]
  startTime: string
  status: string
  ticketCode?: null | string
}

/** The body of a registration request: event, sessions, party, bed, price. */
export type RegistrationRequest = {
  chosenAmount?: null | number
  declaredMethod?: string
  eventId: number | string
  /**
   * A donation on top of the price, in the currency's smallest unit, where
   * the price invites one.
   */
  donation?: number
  /** A visitor with no account: who they are and how to reach them. */
  guest?: { email: string; name: string; phone?: string }
  locale: string
  lodging:
    | { requested: false }
    | {
        checkIn?: string
        checkOut?: string
        chosenAmount?: null | number
        requested: true
      }
  /** The registrant's gender, one of the app's, sent when a bed is asked. */
  gender?: string
  party: PartyMemberInput[]
  sessionIds: string[]
  waiverAccepted: boolean
}

/** The answer to a placed registration, with the checkout URL when due now. */
export type RegistrationPlaced = {
  checkoutUrl?: null | string
  id: number | string
  reservation?: unknown
  status: string
}

/** A change to a registration's party or sessions, with staff's reason. */
export type RegistrationChange = {
  locale?: string
  party?: PartyMemberInput[]
  reason?: string
  sessionIds?: string[]
  /** Staff give several sessions of an event attended in one. */
  severalSessions?: boolean
}

/** A registration taken at the check-in desk, for a guest by name. */
export type WalkInRequest = {
  eventId: number | string
  guest: { email?: string; name: string; phone?: string }
  locale: string
  party: { ageGroup: string; name?: string }[]
  /** Why a party larger than the event allows is accepted; recorded on it. */
  reason?: string
  sessionIds: string[]
}

const events = `/${EVENTS_SLUG}`
const base = `/${REGISTRATIONS_SLUG}`

/** Fetches the open events with a session still to come, in `locale`. */
export const fetchOpenEvents = async (
  locale: string,
): Promise<null | OpenEvent[]> => {
  const found = await fetchDocuments<OpenEvent>(
    `${events}?where[registrationOpen][equals]=true&where[sessions.endTime][greater_than]=${encodeURIComponent(new Date().toISOString())}&depth=1&limit=0&locale=${encodeURIComponent(locale)}`,
  )
  // Its dates, on the browser's clock: the server holds a request to them.
  return (
    found?.filter((event) => isWithinRegistrationWindow(event, Date.now())) ??
    null
  )
}

/**
 * The `populate` query a registration's relations are read with at depth 2: its
 * event's title, whole location (whose time zone its times are in) and whether
 * its registration has closed, and its stay's status alone.
 */
const ROW_POPULATE = [
  `populate[${EVENTS_SLUG}][title]=true`,
  `populate[${EVENTS_SLUG}][location]=true`,
  `populate[${EVENTS_SLUG}][registrationClosesAt]=true`,
  `populate[${EVENTS_SLUG}][registrationOpen]=true`,
  `populate[${RESERVATIONS_SLUG}][status]=true`,
].join('&')

/** Fetches the signed-in member's registrations, latest first, in `locale`. */
export const fetchRegistrations = async (
  memberId: number | string,
  locale: string,
): Promise<null | RegistrationRow[]> =>
  fetchDocuments<RegistrationRow>(
    `${base}?where[customer][equals]=${encodeURIComponent(String(memberId))}&depth=2&limit=0&sort=-startTime&locale=${encodeURIComponent(locale)}&${ROW_POPULATE}`,
  )

/**
 * Fetches the people the signed-in member may add to a registration or a stay;
 * none for a visitor or when the server does not answer.
 */
export const fetchGuestSuggestions = async (): Promise<GuestSuggestion[]> =>
  (await fetchJson<{ people: GuestSuggestion[] }>(`${base}/guest-suggestions`))
    ?.people ?? []

/**
 * A booking someone else made with the signed-in member as a linked guest (a
 * party member tied to their account), as they read it: the event or location,
 * the times, the status, the party, and who made it.
 */
export type LinkedBooking = {
  endTime?: null | string
  event?: null | {
    id: number | string
    location?:
      | null
      | number
      | string
      | { id: number | string; name?: string; timezone?: null | string }
    title: string
  }
  id: number | string
  location?:
    | null
    | number
    | string
    | { id: number | string; name: string; timezone?: null | string }
  party: PartyMember[]
  registeredBy: string
  /** The sessions a registration covers; none on a stay. */
  sessions?: (SessionDays & {
    endTime: string
    label: null | string
    session: string
    startTime: string
  })[]
  startTime: string
  status: string
}

/**
 * Fetches the registrations others made with the signed-in member as a linked
 * guest, latest first, their events in `locale`. The server reads the member
 * from the session.
 */
export const fetchLinkedRegistrations = async (
  locale: string,
): Promise<null | LinkedBooking[]> =>
  fetchDocuments<LinkedBooking>(
    `${base}/linked?locale=${encodeURIComponent(locale)}`,
  )

/** Tells staff that a booking naming the member as a linked guest is wrong. */
export const reportIncorrectBooking = (
  collection: 'reservations' | 'registrations',
  id: number | string,
): Promise<Outcome<{ reported: true }>> =>
  postJson(`/${collection}/${id}/not-right`, 'POST')

/**
 * Requests a place at an event. A visitor passes the page's captcha answer as
 * `captchaToken` and gets only `{ sent: true }`; the rest comes by email.
 */
export const requestRegistration = (
  request: RegistrationRequest,
  { captchaToken }: { captchaToken?: null | string } = {},
): Promise<Outcome<RegistrationPlaced>> =>
  postJson(`${base}/request`, 'POST', request, {
    // The header the server's captcha check reads the token from.
    headers: captchaToken ? { 'x-captcha-response': captchaToken } : {},
  })

/** Cancels a registration the member holds, within the self-service window. */
export const cancelRegistration = (
  id: number | string,
): Promise<Outcome<RegistrationRow>> =>
  postJson(`${base}/${id}`, 'PATCH', { status: 'cancelled' })

/** Cancels a visitor's registration with the cancel key from its email. */
export const cancelVisitorRegistration = (
  id: number | string,
  key: string,
): Promise<Outcome<{ id: number | string; status: string }>> =>
  postJson(
    `${base}/${encodeURIComponent(String(id))}/cancel?${new URLSearchParams({ key })}`,
    'POST',
  )

/**
 * Changes a registration's party or sessions, by the member within the
 * self-service window or by staff with a reason. Capacity is checked and the
 * price quoted again; a card payment due now answers with the processor's page.
 */
export const changeRegistration = (
  id: number | string,
  change: RegistrationChange,
): Promise<Outcome<RegistrationPlaced>> =>
  postJson(`${base}/${id}/change`, 'PUT', change)

/** Registers a walk-in at the check-in desk and returns the desk's view. */
export const registerWalkIn = (
  request: WalkInRequest,
): Promise<Outcome<CheckInRegistration>> =>
  postJson(`${base}/walk-in`, 'POST', request)

/**
 * Fetches the check-in desk's view of the registration a scanned ticket names,
 * the event and its sessions in `locale`; refused for a code this app did not
 * issue.
 */
export const fetchCheckInAnswerByCode = (
  code: string,
  locale: string,
): Promise<Outcome<CheckInRegistration>> =>
  postJson(
    `${base}/ticket/${encodeURIComponent(code)}/check-in?locale=${encodeURIComponent(locale)}`,
    'GET',
  )

/** Checks attendees in for a session at the check-in desk. */
export const checkInAttendees = (
  id: number | string,
  { attendees, session }: { attendees: string[]; session: string },
): Promise<Outcome<CheckInRegistration>> =>
  postJson(`${base}/${id}/check-in`, 'POST', { attendees, session })

/** Undoes one check-in at the check-in desk. */
export const undoCheckIn = (
  id: number | string,
  checkInId: string,
): Promise<Outcome<CheckInRegistration>> =>
  postJson(`${base}/${id}/check-in/${encodeURIComponent(checkInId)}`, 'DELETE')

/** Records money taken at the check-in desk, in the smallest currency unit. */
export const recordCheckInPayment = (
  id: number | string,
  entry: { amount: number; method: CounterPaymentMethod; reference?: string },
): Promise<Outcome<CheckInRegistration>> =>
  postJson(`${base}/${id}/check-in-payment`, 'POST', entry)

/** Records the guest's waiver acceptance at the desk, in the language read. */
export const recordCheckInWaiver = (
  id: number | string,
  { locale }: { locale: string },
): Promise<Outcome<CheckInRegistration>> =>
  postJson(`${base}/${id}/check-in-waiver`, 'POST', { locale })

/**
 * Returns whether a registration for the event names each person in its party:
 * where the event asks, and always where it has a waiver or lodging. The server
 * checks the same rule.
 */
export const shouldAskPartyNames = (event: {
  askedWaiver?: unknown
  lodging?: null | { offer?: null | string }
  party?: null | { askNames?: boolean | null }
}): boolean =>
  Boolean(event.party?.askNames) ||
  (event.lodging?.offer ?? 'none') !== 'none' ||
  Boolean(event.askedWaiver)
