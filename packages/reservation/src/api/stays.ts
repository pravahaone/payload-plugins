import type { PaymentReportView } from '@pravahaone/payload-payment/api'
import type { CounterPaymentMethod } from '@pravahaone/payload-payment/lib'
import { docsOf, read, send, type Outcome } from '@pravahaone/shared'

import type { Pricing } from '../lib/pricing'
import type { StayPurpose } from '../lib/purposes'
import type { HouseStay } from '../lib/stay-check-in'
import { RESERVATIONS_SLUG } from '../slugs'
import type { LinkedBooking } from './registrations'

/**
 * A house a stay can be at, with the stay types its rooms offer and their
 * prices (`GET /api/reservations/houses`). With one type, the request is
 * quoted its price; with several, the house's coordinator settles which.
 */
export type StayLocation = {
  id: number | string
  name: string
  /** The zone the house keeps: the dates and times a guest asks for are on its clock. */
  timeZone: string
  stayTypes: {
    /** Whether a stay of the type here asks a waiver. */
    asksWaiver: boolean
    id: number | string
    name: string
    pricing: null | Pricing
    /** The slug of the waiver a stay of the type accepts; `null` where it asks none or the waiver has no page. */
    waiverSlug?: null | string
  }[]
}

/** An accompanying guest, as a booking form holds it and the account's lists read it: `''` where nothing is chosen yet. */
export type PartyMember = {
  /** The guest's account, where the member picked a person related to them. */
  account?: null | number | string | { id: number | string }
  ageGroup: '' | 'adult' | 'minor'
  /** One of the site's genders' codes. */
  gender: string
  /** The stored row's id; absent for a guest not saved yet. */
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
 * A stay as the account's list reads it, at depth 2: where it is by name,
 * and the room where the reader may read rooms (staff); a member reads the
 * room as its id.
 */
export type StayRow = {
  endTime: string
  guestCount: number
  id: number | string
  location?:
    | { id: number | string; name: string; timeZone?: null | string }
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
  /** The guest's account, from a person `guestSuggestions` offered; kept on a row sent with its `id`, `null` clears it. */
  account?: null | number | string
  ageGroup: string
  gender?: null | string
  /** The stored row's id, for a change that keeps it. */
  id?: null | string
  name?: string
  needsBed?: boolean | null
}

/** What a stay is asked for: the nights, the location, the party and the price chosen. */
export type StayRequest = {
  chosenAmount?: null | number
  declaredMethod?: string
  endTime: string
  /** The gender of the person staying, one of the site's, for room allocation. */
  gender?: string
  /** A gift beside the price, in the smallest unit, where the price invites one. */
  gift?: number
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
 * What the account page's edit changes on a stay a member holds. The
 * collection takes the dates from its owner too, outside the self-service
 * deadline, quoting the stay again.
 */
export type StayChanges = Partial<
  Pick<
    StayRequest,
    'party' | 'purpose' | 'purposeOther' | 'reference' | 'travelNotes'
  >
>

const base = `/${RESERVATIONS_SLUG}`

/** The houses that take stays, each with its stay types and their prices. */
export const stayLocations = async (): Promise<null | StayLocation[]> =>
  docsOf<StayLocation>(`${base}/houses`)

/**
 * A stay type's price as the request quotes it: the first active one's, or
 * the one named. Nothing where none is priced or the server did not answer.
 */
export const stayPricing = async ({
  stayType,
}: { stayType?: null | number | string } = {}): Promise<null | Pricing> => {
  const query = stayType
    ? `?stayType=${encodeURIComponent(String(stayType))}`
    : ''
  const data = await read<{ pricing?: null | Pricing }>(
    `${base}/pricing${query}`,
  )
  return data?.pricing ?? null
}

/** The signed-in member's stays, latest first, with where each is. */
export const staysOf = async (
  memberId: number | string,
): Promise<null | StayRow[]> =>
  docsOf<StayRow>(
    `${base}?where[customer][equals]=${encodeURIComponent(String(memberId))}&depth=2&limit=0&sort=-startTime`,
  )

/** The stays others made with the member as a linked guest, latest first, with where each is. */
export const linkedStaysOf = async (
  memberId: number | string,
): Promise<null | LinkedBooking[]> =>
  docsOf<LinkedBooking>(
    `${base}?where[party.account][equals]=${encodeURIComponent(String(memberId))}&depth=1&limit=0&sort=-startTime`,
  )

/** Ask for a stay; the answer is the record made, pending or confirmed. */
export const requestStay = (
  request: StayRequest,
): Promise<Outcome<{ id: number | string; status: string }>> =>
  send(`${base}/request`, 'POST', request)

/** Change what a member may of a stay they hold. */
export const changeStay = (
  id: number | string,
  changes: StayChanges,
): Promise<Outcome<StayRow>> => send(`${base}/${id}`, 'PATCH', changes)

/** Cancel a stay the member holds, within the window the location allows. */
export const cancelStay = (id: number | string): Promise<Outcome<StayRow>> =>
  send(`${base}/${id}`, 'PATCH', { status: 'cancelled' })

/** Records a guest's arrival at the house's check-in desk. */
export const houseCheckIn = (
  id: number | string,
): Promise<Outcome<HouseStay>> => send(`${base}/${id}/house/check-in`, 'POST')

/** Undoes an arrival recorded by mistake. */
export const houseUndoCheckIn = (
  id: number | string,
): Promise<Outcome<HouseStay>> =>
  send(`${base}/${id}/house/undo-check-in`, 'POST')

/** Stamp a guest's departure; the stay is completed. */
export const houseCheckOut = (
  id: number | string,
): Promise<Outcome<HouseStay>> => send(`${base}/${id}/house/check-out`, 'POST')

/** Mark a guest who never came; the stay is a no-show. */
export const houseMissed = (id: number | string): Promise<Outcome<HouseStay>> =>
  send(`${base}/${id}/house/missed`, 'POST')

/**
 * Record money taken at the house, the amount in the currency's smallest
 * unit: what is owing goes to the stay, and the rest is answered as the
 * gift recorded beside it.
 */
export const recordHousePayment = (
  id: number | string,
  entry: { amount: number; method: CounterPaymentMethod; reference?: string },
): Promise<Outcome<{ gift: number; stay: HouseStay }>> =>
  send(`${base}/${id}/house/payment`, 'POST', entry)

/** A visitor's stay as its page reads it: the nights, the house, how many stay, the status and the money. */
export type VisitorStay = Pick<
  StayRow,
  'endTime' | 'guestCount' | 'id' | 'payment' | 'startTime' | 'status'
> & {
  location: null | {
    id: number | string
    name: string
    timeZone: null | string
  }
}

/** A visitor's stay, opened by its link's key, with the house named in `locale`. */
export const readVisitorStay = (
  id: number | string,
  key: string,
  locale: string,
): Promise<null | VisitorStay> =>
  read<VisitorStay>(
    `${base}/${encodeURIComponent(String(id))}/view?${new URLSearchParams({ key, locale })}`,
  )

/** Cancel a visitor's stay by its link's key, within the window the house allows. */
export const cancelVisitorStay = (
  id: number | string,
  key: string,
): Promise<Outcome<VisitorStay>> =>
  send(
    `${base}/${encodeURIComponent(String(id))}/cancel?${new URLSearchParams({ key })}`,
    'POST',
  )
