import { dayInZone } from '@pravahaone/shared/zones'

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
  /** The day, `YYYY-MM-DD` on the house's clock. */
  day: string
  house: { id: string; name: string; timeZone: string }
  /** In, and leaving that day or overdue. */
  leaving: HouseStayRow[]
  /** In, and leaving after that day. */
  staying: HouseStayRow[]
}

/** A stay on the house desk's sheet. */
export type HouseStay = HouseStayRow & {
  /** The name of the account each party row links to, in the party's order; none for an unlinked row. */
  accounts: (null | string)[]
  email: null | string
  /** The event a stay was booked with, when it was. */
  event: null | { title: string }
  /** Whether the stay costs nothing because its guest stays without charge. */
  freeStay: boolean
  hosted: boolean
  house: { id: string; name: string; timeZone: string }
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
  /** Why the guest is staying, as booked: a purpose's value, and the words for `other`. */
  purpose: null | { other: null | string; value: string }
  travelNotes: null | string
  waiver: null | HouseStamp
  /** Whether the stay asks a waiver: one frozen for it, or one accepted. */
  waiverAsked: boolean
}

/**
 * Where a stay stands on a day, on the house's clock: not yet in and due
 * by then (`arriving`, a late arrival too), in and due to leave by then
 * (`leaving`, an overstay too), in and staying on (`staying`), or none of
 * these (`null`: closed, out, or not due yet).
 */
export const houseSectionOf = (
  row: Pick<
    HouseStayRow,
    'arrival' | 'checkedIn' | 'checkedOut' | 'departure' | 'status'
  >,
  day: string,
  timeZone?: null | string,
): 'arriving' | 'leaving' | 'staying' | null => {
  if (row.checkedOut) return null
  if (row.checkedIn) {
    if (row.status !== 'confirmed') return null
    return dayInZone(row.departure, timeZone) <= day ? 'leaving' : 'staying'
  }
  if (row.status !== 'confirmed' && row.status !== 'pending') return null
  return dayInZone(row.arrival, timeZone) <= day &&
    dayInZone(row.departure, timeZone) >= day
    ? 'arriving'
    : null
}
