import { getDayInZone } from '@pravahaone/shared/zones'

/** An arrival or departure the house desk recorded: when, and by whom. */
export type HouseStamp = { at: string; by: string }

/** A stay as a line of the house check-in desk's day. */
export type HouseStayRow = {
  /** When the stay begins and ends, as booked. */
  arrival: string
  checkedIn: HouseStamp | null
  checkedOut: HouseStamp | null
  currency: string
  departure: string
  guestCount: number
  id: string
  name: string
  /** What is still to pay, in the smallest unit of the currency. */
  owing: number
  party: string[]
  paymentStatus: string
  room: null | string
  status: string
}

/** One house's day in its time zone: who arrives, who stays, who leaves. */
export type HouseDay = {
  /** Not yet checked in: arriving that day, or due earlier and not come. */
  arriving: HouseStayRow[]
  /** The day, `YYYY-MM-DD` in the house's time zone. */
  day: string
  house: { id: string; name: string; timezone: string }
  /** Checked in, and leaving that day or overdue. */
  leaving: HouseStayRow[]
  /** Checked in, and leaving after that day. */
  staying: HouseStayRow[]
}

/**
 * A stay as the house check-in desk shows it: a plain record built on the
 * server from a stay read with `overrideAccess`, holding only what the desk
 * shows. Importable from client components.
 */
export type HouseStay = HouseStayRow & {
  /** The account name each party member links to, in order, else `null`. */
  accounts: (null | string)[]
  email: null | string
  /** The event a stay was booked with, when it was. */
  event: null | { title: string }
  /** Whether the stay costs nothing because its guest stays without charge. */
  freeStay: boolean
  hosted: boolean
  house: { id: string; name: string; timezone: string }
  party: string[]
  payment: {
    agreed: number
    currency: string
    entries: {
      amount: number
      at: string
      by: string
      id: string
      method: string
      reference: null | string
    }[]
    paid: number
    settlement: null | string
    status: string
  }
  phone: null | string
  /** Why the guest is staying: a purpose's value, and the text for `other`. */
  purpose: null | { other: null | string; value: string }
  travelNotes: null | string
  waiver: null | HouseStamp
  /** Whether the stay asks for a waiver: one frozen for it, or one accepted. */
  waiverAsked: boolean
}

/**
 * Returns where a stay stands on a day, in the house's time zone: not yet
 * checked in and due by then (`arriving`, late arrivals included), checked in
 * and due to leave by then (`leaving`, overstays included), checked in and
 * staying on (`staying`), or none of these (`null`: closed, left, or not due
 * yet).
 */
export const getHouseSection = (
  row: Pick<
    HouseStayRow,
    'arrival' | 'checkedIn' | 'checkedOut' | 'departure' | 'status'
  >,
  day: string,
  timezone?: null | string,
): 'arriving' | 'leaving' | 'staying' | null => {
  if (row.checkedOut) return null
  if (row.checkedIn) {
    if (row.status !== 'confirmed') return null
    return getDayInZone(row.departure, timezone) <= day ? 'leaving' : 'staying'
  }
  if (row.status !== 'confirmed' && row.status !== 'pending') return null
  return getDayInZone(row.arrival, timezone) <= day &&
    getDayInZone(row.departure, timezone) >= day
    ? 'arriving'
    : null
}
