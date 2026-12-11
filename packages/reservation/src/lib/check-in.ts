/**
 * What the desk screens are given: plain
 * records built on the server from a registration read with access
 * overridden, carrying only what the desk shows, never the member's or
 * the guest's whole document. Importable from client components.
 */

/** One person a registration brings, and whether they are in, per session. */
type CheckInAttendee = {
  /** The name of the account a party row links to; none for the registrant or an unlinked row. */
  accountName: null | string
  /** `registrant`, or the party row's id: what the check-in endpoint takes. */
  id: string
  /** A party row under the age an adult starts at, marked at the desk. */
  minor: boolean
  name: string
  registrant: boolean
}

/** One check-in row as the desk shows it. */
export type CheckInRecord = {
  at: string
  attendee: string
  by: string
  id: string
  session: string
}

export type CheckInSession = {
  endTime: string
  id: string
  label?: null | string
  /** When the desk may start checking people in: the start, less the event's window. */
  opensAt?: string
  startTime: string
}

/** A party row as stored, sent back whole when the desk adds a name. */
type CheckInPartyRow = {
  ageGroup: 'adult' | 'minor'
  gender?: null | string
  id: string
  name: string
  needsBed: boolean
}

/** Someone the desk can ask: a name, an email, a phone where the account has one. */
export type CheckInContact = {
  email: string
  name: null | string
  phone: null | string
}

/** A registration on the desk screen. */
/** A registration's bed, as the event desk shows it. */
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

export type CheckInRegistration = {
  /** The moment the answer was made, from which the screen counts toward a session's check-in. */
  asOf: string
  attendees: CheckInAttendee[]
  checkIns: CheckInRecord[]
  code: string
  /** The session the desk is working (`currentSessionOf`), among the registration's. */
  currentSession: null | string
  checkInCode: null | string
  email: null | string
  /** The event, with the zone its location keeps: its times are written in it. */
  event: {
    /** Whether the event names a waiver; a free one that books no bed may not. */
    asksWaiver: boolean
    id: string
    sessions: CheckInSession[]
    timeZone: string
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
    /** The ledger as the desk reads it, in the order the money was received. */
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
   * held; none when no bed was asked for. The room is the coordinator's,
   * so the desk only reads it.
   */
  stay: CheckInStay
  /**
   * Whoever looks after bookings, by name and how to reach them: who can
   * do what the desk cannot. That is to confirm a registration waiting for
   * a vouch, to approve a waitlisted one, or to seat a party past a full
   * hall.
   */
  confirmers: CheckInContact[]
  /** Whether the desk member reading it may seat a party past a full hall. */
  mayOverrideCapacity: boolean
  waiver: null | {
    acceptedAt: null | string
    acceptedBy: null | string
    locale: null | string
    title: null | string
  }
}

/** A registration as a row of the event's desk list. */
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
  /** The party's names, each marked when under the age an adult starts at, with the account a row links to. */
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

/** When the desk may start checking people in for a session: its start, less the window in minutes. */
export const checkInOpensAt = (
  startTime: string,
  minutesBefore: number,
): string =>
  new Date(new Date(startTime).getTime() - minutesBefore * 60_000).toISOString()

/**
 * The session a desk is working, of those given: the one in progress, else
 * the next to start, else the last that ran. The desk screen opens it and
 * names it on its button, and folds the others away, so a tick on the
 * second day of three lands on that day.
 */
export const currentSessionOf = (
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

/** An event as the desk's front page lists it, with its registrations counted. */
export type CheckInEvent = {
  firstStart: null | string
  id: string
  lastEnd: null | string
  registrations: number
  /** The time zone of the event's location, which its days are counted in. */
  timeZone: string
  title: string
}
