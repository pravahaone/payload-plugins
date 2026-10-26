import type { ListableOccurrence } from '@pravahaone/payload-content/registries'
import { DAYS } from '@pravahaone/payload-fields/hours'
import { dayInZone, instantInZone } from '@pravahaone/shared/zones'

/** A day an activity may repeat on, by the name a location's hours store. */
export type Weekday = (typeof DAYS)[number]

/** Which of a month's weekdays a monthly activity falls on. */
export const WEEKS_OF_MONTH = [
  'first',
  'second',
  'third',
  'fourth',
  'last',
] as const
type WeekOfMonth = (typeof WEEKS_OF_MONTH)[number]

/** How an activity repeats, as the document keeps it. */
export type Repeats = {
  day?: null | string
  days?: null | readonly string[]
  every?: 'month' | 'week' | null
  week?: null | string
}

/**
 * A row of an activity's times: a start, an optional end, and the months it
 * applies in.
 */
export type TimeRow = {
  end?: null | string
  /** The first month (1–12) the row holds in; none is every month. */
  from?: null | number | string
  start?: null | string
  /** The last month (1–12) the row holds in, which may come round after December. */
  until?: null | number | string
}

/** A calendar day as numbers: the month is 1–12. */
type Day = { day: number; month: number; year: number }

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

const pad = (value: number): string => String(value).padStart(2, '0')

/**
 * The instant a clock time on a calendar day falls at in a zone, a day the
 * clocks change on included; without a zone, UTC.
 */
export const instantAt = (
  { day, month, year }: Day,
  time: string,
  timeZone?: string,
): Date => instantInZone(`${year}-${pad(month)}-${pad(day)}`, time, timeZone)

/** The calendar day an instant falls on in a zone, or in UTC. */
export const dayIn = (instant: Date, timeZone?: string): Day => {
  const [year, month, day] = dayInZone(instant, timeZone).split('-').map(Number)
  return { day: day!, month: month!, year: year! }
}

/** The calendar day after `day`. */
const nextDay = ({ day, month, year }: Day): Day => {
  const date = new Date(Date.UTC(year, month - 1, day + 1))
  return {
    day: date.getUTCDate(),
    month: date.getUTCMonth() + 1,
    year: date.getUTCFullYear(),
  }
}

/** The weekday of a calendar day, by the stored name. */
const weekdayOf = ({ day, month, year }: Day): Weekday =>
  DAYS[(new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7]!

const daysInMonth = ({ month, year }: Day): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

/** Returns whether an activity falls on a calendar day, by how it repeats. */
export const fallsOn = (repeats: Repeats | null | undefined, day: Day) => {
  const weekday = weekdayOf(day)
  if (repeats?.every === 'month') {
    if (repeats.day !== weekday) return false
    if (repeats.week === 'last') return day.day + 7 > daysInMonth(day)
    const nth = WEEKS_OF_MONTH.indexOf(repeats.week as WeekOfMonth)
    return nth >= 0 && Math.ceil(day.day / 7) === nth + 1
  }
  return (repeats?.days ?? []).includes(weekday)
}

/**
 * Returns whether a row of times applies in a month: every month, or a span
 * of months that may cross the new year.
 */
export const holdsIn = (row: TimeRow, month: number): boolean => {
  const from = Number(row.from)
  const until = Number(row.until)
  if (!from || !until) return true
  return from <= until
    ? month >= from && month <= until
    : month >= from || month <= until
}

/**
 * Returns the times an activity falls on, as instants, over the whole days
 * in its location's time zone from the day `from` falls on there to the day
 * `until` does: each day it repeats on, at each row of its times that applies
 * in that month. A day already begun keeps its earlier times, so a
 * location's page shows the whole of today.
 */
export const occurrencesOf = (
  {
    repeats,
    times,
  }: { repeats?: null | Repeats; times?: null | readonly TimeRow[] },
  { from, until }: { from: Date; until: Date },
  timeZone?: string,
): ListableOccurrence[] => {
  const occurrences: ListableOccurrence[] = []
  const last = dayIn(until, timeZone)
  const lastKey = Date.UTC(last.year, last.month - 1, last.day)
  const first = dayIn(from, timeZone)
  for (
    let key = Date.UTC(first.year, first.month - 1, first.day);
    key <= lastKey;
    key += 86_400_000
  ) {
    const date = new Date(key)
    const day = {
      day: date.getUTCDate(),
      month: date.getUTCMonth() + 1,
      year: date.getUTCFullYear(),
    }
    if (!fallsOn(repeats, day)) continue
    for (const row of times ?? []) {
      if (!row.start || !TIME.test(row.start) || !holdsIn(row, day.month))
        continue
      occurrences.push({
        ...(row.end && TIME.test(row.end)
          ? {
              // An end at or before the start is the next morning's.
              end: instantAt(
                row.end > row.start ? day : nextDay(day),
                row.end,
                timeZone,
              ).toISOString(),
            }
          : {}),
        start: instantAt(day, row.start, timeZone).toISOString(),
      })
    }
  }
  return occurrences.sort((a, b) => a.start.localeCompare(b.start))
}
