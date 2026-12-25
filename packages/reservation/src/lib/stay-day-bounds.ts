import { getEventDays, getEventNights } from './get-event-nights'

const DAY = 24 * 60 * 60 * 1000

/**
 * The longest stay a guest may request themselves, in nights; it also sets the
 * limit of `payload-reserve` for a flexible booking.
 */
export const LONGEST_STAY_NIGHTS = 30

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10)

/**
 * Returns the days a guest's own dates may take for a bed booked with an
 * event, each a calendar day (`YYYY-MM-DD`), or null without a session. They
 * are the bounds `resolveLodging` holds a request to, for a form to offer
 * before the server refuses: arrival from `today`, or from the longest stay
 * before the first day, to the last day of the sessions attended; departure
 * after the arrival (`checkIn`, else the event's own) and not before their
 * first day, and no more nights than the longest stay or the event's own.
 */
export const getStayDayBounds = ({
  checkIn,
  lastNight,
  sessions,
  timeZone,
  today,
}: {
  /** The arrival now chosen; empty is the event's own. */
  checkIn?: null | string
  lastNight?: 'after' | 'before' | null
  sessions: readonly { endTime: string; startTime: string }[]
  timeZone?: null | string
  /** Today in the same zone, which an arrival is not before. */
  today: string
}): null | {
  checkIn: { max: string; min: string }
  checkOut: { max: string; min: string }
} => {
  if (sessions.length === 0) return null
  const { first, last } = getEventDays(sessions, timeZone)
  const own = getEventNights(sessions, timeZone, lastNight)
  const ownNights = Math.round(
    (Date.parse(`${own.checkOut}T00:00:00Z`) -
      Date.parse(`${own.checkIn}T00:00:00Z`)) /
      DAY,
  )
  const longest = Math.max(LONGEST_STAY_NIGHTS, ownNights)
  const earliest = addDays(first, -longest)
  const arrival = checkIn || own.checkIn
  const dayAfter = addDays(arrival, 1)
  return {
    checkIn: { max: last, min: today > earliest ? today : earliest },
    checkOut: {
      max: addDays(arrival, longest),
      min: dayAfter > first ? dayAfter : first,
    },
  }
}
