import type { PaymentReportView } from '@pravahaone/payload-payment/api'
import type { CounterPaymentMethod } from '@pravahaone/payload-payment/lib'
import {
  fetchDocuments,
  fetchJson,
  postJson,
  type Outcome,
} from '@pravahaone/shared'

import type { Pricing } from '../lib/pricing'
import type { HouseStay } from '../lib/stay-check-in'
import type { StayPurpose } from '../lib/stay-purposes'
import { RESERVATIONS_SLUG } from '../slugs'
import type { LinkedBooking } from './registrations'

/**
 * A house (a location that takes stays) with the stay types its rooms offer and
 * their prices (`GET /api/reservations/houses`). With one type, the request is
 * quoted its price; with several, the house's coordinator chooses.
 */
export type StayLocation = {
  id: number | string
  name: string
  /** The house's time zone, which the dates and times a guest asks are in. */
  timezone: string
  stayTypes: {
    /** Whether a stay of the type here asks for a waiver. */
    asksWaiver: boolean
    id: number | string
    name: string
    pricing: null | Pricing
    /**
     * The slug of the waiver a stay of the type accepts; `null` where it asks
     * for none or the waiver has no page.
     */
    waiverSlug?: null | string
  }[]
}

/** A party member as a booking form holds it: `''` where not yet chosen. */
export type PartyMember = {
  /** The guest's account, where the member picked a person related to them. */
  account?: null | number | string | { id: number | string }
  ageGroup: '' | 'adult' | 'minor'
  /** The code of one of the app's genders. */
  gender: string
  /** The stored party member's id; absent for a guest not saved yet. */
  id?: null | string
  /** `''` where the booking asks numbers only. */
  name: string
  needsBed?: boolean
}

/** How a booking stands with money, as the record carries it. */
export type BookingPayment = {
  amountAgreed?: null | number
  amountPaid?: null | number
  currency?: null | string
  declaredMethod?: null | string
  /** The payment the member says they sent, while it waits for the bank. */
  report?: null | number | PaymentReportView | string
  settlement?: null | string
  status?: null | string
}

/**
 * A stay as the account's list reads it, at depth 2: the location by name, and
 * the room for a reader who may read rooms (staff); a member reads the room as
 * its id.
 */
export type StayRow = {
  endTime: string
  guestCount: number
  id: number | string
  location?:
    | { id: number | string; name: string; timezone?: null | string }
    | null
    | number
    | string
  party?: null | PartyMember[]
  payment?: BookingPayment | null
  purpose?: string
  purposeOther?: string
  reference?: string
  resource?:
    | {
        id: number | string
        name: string
      }
    | number
    | string
  startTime: string
  status: string
  travelNotes?: string
}

/** A person in a party as a request or a change sends it. */
export type PartyMemberInput = {
  /**
   * The guest's account, from a person `fetchGuestSuggestions` offered; kept
   * on a party member sent with its `id`, and cleared by `null`.
   */
  account?: null | number | string
  ageGroup: string
  gender?: null | string
  /** The stored party member's id, for a change that keeps it. */
  id?: null | string
  name?: string
  needsBed?: boolean | null
}

/** The body of a stay request: nights, location, party and price. */
export type StayRequest = {
  chosenAmount?: null | number
  declaredMethod?: string
  endTime: string
  /** The gender of the person staying, one of the app's, for allocation. */
  gender?: string
  /**
   * A donation on top of the price, in the currency's smallest unit, where
   * the price invites one.
   */
  donation?: number
  locationId: number | string
  party: PartyMemberInput[]
  purpose: StayPurpose | (string & {})
  purposeOther?: string
  reference?: string
  startTime: string
  travelNotes?: string
  waiverAccepted: boolean
}

/**
 * What the account page's edit changes on a stay a member holds. The collection
 * also takes new dates from its owner before the self-service deadline, and
 * quotes the stay again.
 */
export type StayChanges = Partial<
  Pick<
    StayRequest,
    'party' | 'purpose' | 'purposeOther' | 'reference' | 'travelNotes'
  >
>

const base = `/${RESERVATIONS_SLUG}`

/** Fetches the houses that take stays, each with its stay types and prices. */
export const fetchStayHouses = async (): Promise<null | StayLocation[]> =>
  fetchDocuments<StayLocation>(`${base}/houses`)

/**
 * Fetches a stay type's price as the request quotes it: the first active
 * type's, or the named one's. `null` when none is priced or the server does not
 * answer.
 */
export const fetchStayPricing = async ({
  stayType,
}: { stayType?: null | number | string } = {}): Promise<null | Pricing> => {
  const query = stayType
    ? `?stayType=${encodeURIComponent(String(stayType))}`
    : ''
  const data = await fetchJson<{ pricing?: null | Pricing }>(
    `${base}/pricing${query}`,
  )
  return data?.pricing ?? null
}

/** Fetches the signed-in member's stays, latest first, with their locations. */
export const fetchStays = async (
  memberId: number | string,
): Promise<null | StayRow[]> =>
  fetchDocuments<StayRow>(
    `${base}?where[customer][equals]=${encodeURIComponent(String(memberId))}&depth=2&limit=0&sort=-startTime`,
  )

/** Fetches the stays others made with the member as a linked guest. */
export const fetchLinkedStays = async (): Promise<null | LinkedBooking[]> =>
  fetchDocuments<LinkedBooking>(`${base}/linked`)

/** Requests a stay and returns the stay made, pending or confirmed. */
export const requestStay = (
  request: StayRequest,
): Promise<Outcome<{ id: number | string; status: string }>> =>
  postJson(`${base}/request`, 'POST', request)

/** Changes what a member may change on a stay they hold. */
export const changeStay = (
  id: number | string,
  changes: StayChanges,
): Promise<Outcome<StayRow>> => postJson(`${base}/${id}`, 'PATCH', changes)

/** Cancels a stay the member holds, within its self-service window. */
export const cancelStay = (id: number | string): Promise<Outcome<StayRow>> =>
  postJson(`${base}/${id}`, 'PATCH', { status: 'cancelled' })

/** Records a guest's arrival at the house's check-in desk. */
export const checkInStay = (id: number | string): Promise<Outcome<HouseStay>> =>
  postJson(`${base}/${id}/house/check-in`, 'POST')

/** Undoes an arrival recorded by mistake. */
export const undoStayCheckIn = (
  id: number | string,
): Promise<Outcome<HouseStay>> =>
  postJson(`${base}/${id}/house/undo-check-in`, 'POST')

/** Records a guest's departure, which completes the stay. */
export const checkOutStay = (
  id: number | string,
): Promise<Outcome<HouseStay>> =>
  postJson(`${base}/${id}/house/check-out`, 'POST')

/** Records a guest who never came, which marks the stay a no-show. */
export const recordStayNoShow = (
  id: number | string,
): Promise<Outcome<HouseStay>> => postJson(`${base}/${id}/house/missed`, 'POST')

/**
 * Records money taken at the house, the amount in the currency's smallest unit:
 * what is owed goes to the stay, and the rest is returned as the donation
 * recorded with it.
 */
export const recordHousePayment = (
  id: number | string,
  entry: { amount: number; method: CounterPaymentMethod; reference?: string },
): Promise<Outcome<{ donation: number; stay: HouseStay }>> =>
  postJson(`${base}/${id}/house/payment`, 'POST', entry)

/** A visitor's stay as its page reads it. */
export type VisitorStay = Pick<
  StayRow,
  'endTime' | 'guestCount' | 'id' | 'payment' | 'startTime' | 'status'
> & {
  location: null | {
    id: number | string
    name: string
    timezone: null | string
  }
}

/** Fetches a visitor's stay with its link's key, named in `locale`. */
export const fetchVisitorStay = (
  id: number | string,
  key: string,
  locale: string,
): Promise<null | VisitorStay> =>
  fetchJson<VisitorStay>(
    `${base}/${encodeURIComponent(String(id))}/view?${new URLSearchParams({ key, locale })}`,
  )

/** Cancels a visitor's stay with its link's key, within its window. */
export const cancelVisitorStay = (
  id: number | string,
  key: string,
): Promise<Outcome<VisitorStay>> =>
  postJson(
    `${base}/${encodeURIComponent(String(id))}/cancel?${new URLSearchParams({ key })}`,
    'POST',
  )
