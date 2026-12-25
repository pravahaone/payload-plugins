import type { SessionDays } from './session-days'

/** One person a registration brings, and whether they are in, per session. */
type CheckInAttendee = {
  /** The name of the account a party member links to, else `null`. */
  accountName: null | string
  /** `registrant`, or the party member's id, as the check-in endpoint takes. */
  id: string
  /** Whether the person is under the age of majority, marked at the desk. */
  minor: boolean
  name: string
  registrant: boolean
}

/** One check-in as the desk shows it. */
export type CheckInRecord = {
  at: string
  attendee: string
  by: string
  id: string
  session: string
}

export type CheckInSession = SessionDays & {
  endTime: string
  id: string
  label?: null | string
  /** When check-in opens: the start, less the event's check-in window. */
  opensAt?: string
  startTime: string
}

/** A party member as stored, sent back whole when the desk adds a name. */
type CheckInPartyRow = {
  ageGroup: 'adult' | 'minor'
  gender?: null | string
  id: string
  name: string
  needsBed: boolean
}

/** Someone the desk can contact: a name, an email, and a phone if any. */
export type CheckInContact = {
  email: string
  name: null | string
  phone: null | string
}

/** A registration's bed, as the check-in desk shows it. */
export type CheckInStay =
  | null
  | { requested: true; stay: null }
  | {
      requested: true
      stay: {
        arrival: string
        departure: string
        house: string
        /** The room, once the stay is confirmed; none while it waits. */
        room: null | string
        status: string
      }
    }

/**
 * A registration as the check-in desk screen reads it: a plain record built on
 * the server from a registration read with `overrideAccess`, holding only what
 * the desk shows, never the member's or the guest's whole document.
 * Importable from client components.
 */
export type CheckInRegistration = {
  /** When the answer was made, for the screen's countdown to check-in. */
  asOf: string
  attendees: CheckInAttendee[]
  checkIns: CheckInRecord[]
  code: string
  /** The session the desk is working on (`getCurrentSession`). */
  currentSession: null | string
  checkInCode: null | string
  email: null | string
  /** The event, with its location's time zone, which its times are in. */
  event: {
    /** Whether the event asks for a waiver. */
    asksWaiver: boolean
    id: string
    sessions: CheckInSession[]
    timezone: string
    title: string
  }
  hosted: boolean
  id: string
  name: string
  overrideReason: null | string
  party: CheckInPartyRow[]
  payment: {
    agreed: number
    currency: string
    /** The payment entries, in the order the money was received. */
    entries: {
      amount: number
      at: string
      by: string
      id: string
      method: string
      reference: null | string
    }[]
    paid: number
    status: string
  }
  phone: null | string
  sessions: CheckInSession[]
  status: string
  /**
   * The bed booked with it: where, and the room once its coordinator has
   * confirmed it; `requested` alone when a bed was asked for and none is
   * held; `null` when no bed was asked for. The desk only reads it.
   */
  stay: CheckInStay
  /**
   * Whoever manages bookings, with their contact details: who can confirm a
   * registration waiting for a vouch, approve a waitlisted one, or seat a
   * party over capacity, which the desk cannot.
   */
  confirmers: CheckInContact[]
  /** Whether the staff member reading it may seat a party over capacity. */
  mayOverrideCapacity: boolean
  waiver: null | {
    acceptedAt: null | string
    acceptedBy: null | string
    locale: null | string
    title: null | string
  }
}

/** A registration as a line of the event's check-in list. */
export type CheckInRow = {
  checkedIn: Record<string, number>
  code: string
  currency: string
  /** How the guest said they will pay, when they said. */
  declaredMethod: null | string
  checkInCode: null | string
  email: null | string
  guestCount: number
  id: string
  name: string
  /** What is still to pay, in the smallest unit of the currency. */
  owing: number
  /** The party's names, with whether each is a minor and their account. */
  party: { accountName: null | string; minor: boolean; name: string }[]
  paymentStatus: string
  /** The payment the guest says they sent, while it waits for the bank. */
  reported: null | {
    /** When they said so. */
    at: string
    method: string
    /** The Zelle transaction number, or the check's number. */
    reference: null | string
  }
  sessions: string[]
  status: string
}

/** Returns when check-in opens for a session: its start, less the window. */
export const getCheckInOpenTime = (
  startTime: string,
  minutesBefore: number,
): string =>
  new Date(new Date(startTime).getTime() - minutesBefore * 60_000).toISOString()

/**
 * Returns the session the desk is working on, of those given: the one in
 * progress, else the next to start, else the last that ran. The desk screen
 * opens it and collapses the others, so a check-in on the second day of three
 * is recorded for that day.
 */
export const getCurrentSession = (
  sessions: readonly Pick<CheckInSession, 'endTime' | 'id' | 'startTime'>[],
  now: Date,
): null | string => {
  const at = now.getTime()
  const time = (iso: string) => new Date(iso).getTime()
  const running = sessions.find(
    (session) => time(session.startTime) <= at && at < time(session.endTime),
  )
  if (running) return running.id
  const byStart = [...sessions].sort(
    (a, b) => time(a.startTime) - time(b.startTime),
  )
  return (
    byStart.find((session) => time(session.startTime) > at)?.id ??
    byStart.at(-1)?.id ??
    null
  )
}

/** An event as the check-in desk's list shows it, its registrations counted. */
export type CheckInEvent = {
  firstStart: null | string
  id: string
  lastEnd: null | string
  registrations: number
  /** The time zone of the event's location, which its days are counted in. */
  timezone: string
  title: string
}
