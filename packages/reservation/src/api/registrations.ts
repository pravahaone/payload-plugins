import type { CounterPaymentMethod } from '@pravahaone/payload-payment/lib'
import { docsOf, read, send, type Outcome } from '@pravahaone/shared'

import type { CheckInRegistration } from '../lib/check-in'
import type { GuestSuggestion } from '../lib/guest-suggestions'
import type { Pricing } from '../lib/pricing'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { BookingPayment, PartyMember, PartyMemberInput } from './stays'

/** A session of an event, as a registration chooses it. */
type EventSession = {
  /** None where the event takes no registrations. */
  capacity: null | number
  endTime: string
  id: string
  label?: string
  startTime: string
}

/** An event open to registration, at depth 1: what the form offers. */
export type OpenEvent = {
  attendance: 'any-sessions' | 'whole-event'
  id: number | string
  /** The event's place; its zone is the clock its sessions and nights are read on. */
  location?: { id: number | string; name: string; timeZone?: null | string }
  lodging?: {
    nights?: 'extendable' | 'fixed'
    offer?: 'none' | 'optional' | 'required'
    pricing?: null | Pricing
    stayTypes?: null | (number | string | { id: number | string })[]
  }
  /** What the event asks of each person in a party; names are asked also where it has a waiver or lodging. */
  party?: null | { askNames?: boolean | null; countMinors?: boolean | null }
  pricing?: null | Pricing
  sessions: EventSession[]
  title: string
  /** The waiver a registration accepts, its own or its location's; none asks none. */
  askedWaiver?:
    | null
    | number
    | string
    | { id: number | string; slug?: string; title?: string }
}

/** A registration as the account's list reads it, at depth 2: the event by title and place, the stay by status. */
export type RegistrationRow = {
  checkInCode?: null | string
  endTime: string
  /** The event, its place carrying the zone its times are read in. */
  event?: {
    id: number | string
    location?:
      | null
      | number
      | string
      | { id: number | string; timeZone?: null | string }
    title: string
  }
  guestCount: number
  id: number | string
  lodging?: { requested?: boolean } | null
  party?: null | PartyMember[]
  payment?: BookingPayment | null
  reservation?: null | number | string | { id: number | string; status: string }
  sessions?: null | { session: string }[]
  startTime: string
  status: string
  ticketCode?: null | string
}

/** What a registration is asked for: the event, its sessions, the party, a bed if wanted, and the price chosen. */
export type RegistrationRequest = {
  chosenAmount?: null | number
  declaredMethod?: string
  eventId: number | string
  /** A gift beside the price, in the smallest unit, where the price invites one. */
  gift?: number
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
  /** The registrant's gender, one of the site's, sent where a bed is asked for. */
  gender?: string
  party: PartyMemberInput[]
  sessionIds: string[]
  waiverAccepted: boolean
}

/** What a registration answers with once placed: where it stands, and the processor's page when a card is due now. */
export type RegistrationPlaced = {
  checkoutUrl?: null | string
  id: number | string
  reservation?: unknown
  status: string
}

/** A change to a registration's party or sessions; staff give a reason when it goes over. */
export type RegistrationChange = {
  locale?: string
  party?: PartyMemberInput[]
  reason?: string
  sessionIds?: string[]
}

/** A registration taken at the desk: a guest by name and how to reach them, whatever account they hold. */
export type WalkInRequest = {
  eventId: number | string
  guest: { email?: string; name: string; phone?: string }
  locale: string
  party: { ageGroup: string; name?: string }[]
  /** Why a party larger than the event allows is let in; recorded on it. */
  reason?: string
  sessionIds: string[]
}

const events = `/${EVENTS_SLUG}`
const base = `/${REGISTRATIONS_SLUG}`

/** The events open to registration with a session still to come, at depth 1, in `locale`. */
export const openEvents = async (locale: string): Promise<null | OpenEvent[]> =>
  docsOf<OpenEvent>(
    `${events}?where[registrationOpen][equals]=true&where[sessions.endTime][greater_than]=${encodeURIComponent(new Date().toISOString())}&depth=1&limit=0&locale=${encodeURIComponent(locale)}`,
  )

/**
 * What a registration's relations are read with at depth 2: its event's
 * title and place, the place whole (its zone is the clock the
 * registration's times are read on), and its stay's status alone.
 */
const ROW_POPULATE = [
  `populate[${EVENTS_SLUG}][title]=true`,
  `populate[${EVENTS_SLUG}][location]=true`,
  `populate[${RESERVATIONS_SLUG}][status]=true`,
].join('&')

/** The signed-in member's registrations, latest first, their events in `locale`. */
export const registrationsOf = async (
  memberId: number | string,
  locale: string,
): Promise<null | RegistrationRow[]> =>
  docsOf<RegistrationRow>(
    `${base}?where[customer][equals]=${encodeURIComponent(String(memberId))}&depth=2&limit=0&sort=-startTime&locale=${encodeURIComponent(locale)}&${ROW_POPULATE}`,
  )

/** The people the signed-in member may add to a registration or a stay; none for a visitor, or where the server did not answer. */
export const guestSuggestions = async (): Promise<GuestSuggestion[]> =>
  (await read<{ people: GuestSuggestion[] }>(`${base}/guest-suggestions`))
    ?.people ?? []

/**
 * A booking someone made with the signed-in member as a linked guest, as
 * they read it: the event or the place, the times, the status, their own
 * row, and who made it.
 */
export type LinkedBooking = {
  endTime?: null | string
  event?: null | {
    id: number | string
    location?:
      | null
      | number
      | string
      | { id: number | string; name?: string; timeZone?: null | string }
    title: string
  }
  id: number | string
  location?:
    | null
    | number
    | string
    | { id: number | string; name: string; timeZone?: null | string }
  party: PartyMember[]
  registeredBy: string
  /** The sessions a registration covers; none on a stay. */
  sessions?: {
    endTime: string
    label: null | string
    session: string
    startTime: string
  }[]
  startTime: string
  status: string
}

/**
 * The registrations others made with the signed-in member as a linked
 * guest, latest first, their events in `locale`. The server knows who
 * asks, so nothing names the member.
 */
export const linkedRegistrationsOf = async (
  locale: string,
): Promise<null | LinkedBooking[]> =>
  docsOf<LinkedBooking>(`${base}/linked?locale=${encodeURIComponent(locale)}`)

/** Tell staff that a booking listing the member as a linked guest is not right; nothing on it changes. */
export const reportNotRight = (
  collection: 'reservations' | 'registrations',
  id: number | string,
): Promise<Outcome<{ reported: true }>> =>
  send(`/${collection}/${id}/not-right`, 'POST')

/**
 * Ask for a place at an event; a visitor answers the page's challenge with
 * `captchaToken`, and is answered `{ sent: true }` alone, the rest by mail.
 */
export const requestRegistration = (
  request: RegistrationRequest,
  { captchaToken }: { captchaToken?: null | string } = {},
): Promise<Outcome<RegistrationPlaced>> =>
  send(`${base}/request`, 'POST', request, {
    // The header the server's guard reads the token from.
    headers: captchaToken ? { 'x-captcha-response': captchaToken } : {},
  })

/** Cancel a registration the member holds, within the self-service window. */
export const cancelRegistration = (
  id: number | string,
): Promise<Outcome<RegistrationRow>> =>
  send(`${base}/${id}`, 'PATCH', { status: 'cancelled' })

/** Cancel a visitor's registration by the cancel key its guest's mail carries, within the self-service window. */
export const cancelVisitorRegistration = (
  id: number | string,
  key: string,
): Promise<Outcome<{ id: number | string; status: string }>> =>
  send(
    `${base}/${encodeURIComponent(String(id))}/cancel?${new URLSearchParams({ key })}`,
    'POST',
  )

/**
 * Change a registration's party or sessions, by the member within the
 * window or by staff with a reason: capacity is checked and the price
 * re-quoted, and a card due now answers with the processor's page.
 */
export const changeRegistration = (
  id: number | string,
  change: RegistrationChange,
): Promise<Outcome<RegistrationPlaced>> =>
  send(`${base}/${id}/change`, 'PUT', change)

/** Register someone at the desk; the answer is the desk's view of the registration, its `code` the ticket's. */
export const walkIn = (
  request: WalkInRequest,
): Promise<Outcome<CheckInRegistration>> =>
  send(`${base}/walk-in`, 'POST', request)

/**
 * The desk's view of the registration a scanned ticket names, the event
 * and its sessions in `locale`; refused for a code this site did not issue.
 */
export const checkInRegistrationByCode = (
  code: string,
  locale: string,
): Promise<Outcome<CheckInRegistration>> =>
  send(
    `${base}/ticket/${encodeURIComponent(code)}/check-in?locale=${encodeURIComponent(locale)}`,
    'GET',
  )

/** Checks attendees in for a session at the check-in desk. */
export const checkIn = (
  id: number | string,
  { attendees, session }: { attendees: string[]; session: string },
): Promise<Outcome<CheckInRegistration>> =>
  send(`${base}/${id}/check-in`, 'POST', { attendees, session })

/** Undoes one check-in at the check-in desk. */
export const undoCheckIn = (
  id: number | string,
  checkInId: string,
): Promise<Outcome<CheckInRegistration>> =>
  send(`${base}/${id}/check-in/${encodeURIComponent(checkInId)}`, 'DELETE')

/** Records money taken at the check-in desk, in the smallest currency unit. */
export const recordCheckInPayment = (
  id: number | string,
  entry: { amount: number; method: CounterPaymentMethod; reference?: string },
): Promise<Outcome<CheckInRegistration>> =>
  send(`${base}/${id}/check-in-payment`, 'POST', entry)

/** Record that the guest accepted the event's waiver at the desk, in the language it was read in. */
export const recordCheckInWaiver = (
  id: number | string,
  { locale }: { locale: string },
): Promise<Outcome<CheckInRegistration>> =>
  send(`${base}/${id}/check-in-waiver`, 'POST', { locale })

/**
 * Whether a registration for the event names each person in its party:
 * where the event asks, and always where it has a waiver or lodging. The
 * server holds the same rule (`eventAsksNames`).
 */
export const asksNames = (event: {
  askedWaiver?: unknown
  lodging?: null | { offer?: null | string }
  party?: null | { askNames?: boolean | null }
}): boolean =>
  Boolean(event.party?.askNames) ||
  (event.lodging?.offer ?? 'none') !== 'none' ||
  Boolean(event.askedWaiver)
