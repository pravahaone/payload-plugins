import type { FieldHook } from 'payload'

import { getInstantInZone } from '@pravahaone/shared/zones'

import { getSavedEventTimezone } from '../server/time-zone'
import type { Event } from '../types'

type Session = Partial<NonNullable<Event['sessions']>[number]>
type HookArgs = Parameters<FieldHook>[0]

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Returns the calendar day (`YYYY-MM-DD`) a date without a time names: its day
 * in UTC, as the panel's day picker stores one; undefined for none.
 */
const getDay = (value: unknown): string | undefined => {
  const at = value ? new Date(value as Date | string) : undefined
  return at && !Number.isNaN(at.getTime())
    ? at.toISOString().slice(0, 10)
    : undefined
}

/**
 * Returns the session a save writes: what it gives, over what is stored for a
 * field it leaves out.
 */
const getSavedSession = ({ originalDoc, siblingData }: HookArgs): Session => ({
  ...(originalDoc as Partial<Event> | undefined)?.sessions?.find(
    (row) => row.id === siblingData.id,
  ),
  ...Object.fromEntries(
    Object.entries(siblingData).filter(([, value]) => value !== undefined),
  ),
})

/** Returns whether a save writes the session as an all-day one. */
export const isSavedAllDay = (args: HookArgs): boolean =>
  Boolean(getSavedSession(args).allDay)

/**
 * Sets an all-day session's `firstDay` and `lastDay` to noon in UTC, as the
 * panel's day picker does, so that a day sent alone (`2027-10-04`) shows as
 * itself in the panel; a `lastDay` left out is the first. Clears both on a
 * session with hours.
 */
export const setSessionDay: FieldHook = (args) => {
  const session = getSavedSession(args)
  if (!session.allDay) return null
  const given =
    args.field.name === 'lastDay'
      ? session.lastDay || session.firstDay
      : session.firstDay
  const day = getDay(given)
  return day ? `${day}T12:00:00.000Z` : given
}

/**
 * Sets an all-day session's `startTime` and `endTime`, whatever the write gave:
 * the first moment of its first day and the last of its last day on the clock
 * of the event's location. Every rule that needs a moment reads these.
 */
export const setAllDayTime: FieldHook = async (args) => {
  const session = getSavedSession(args)
  if (!session.allDay) return args.value
  const first = getDay(session.firstDay)
  const last = getDay(session.lastDay) ?? first
  if (!first || !last) return args.value
  const zone = await getSavedEventTimezone(args)
  if (args.field.name === 'startTime') {
    return getInstantInZone(first, '00:00', zone).toISOString()
  }
  const next = new Date(Date.parse(last) + DAY_MS).toISOString().slice(0, 10)
  return new Date(
    getInstantInZone(next, '00:00', zone).getTime() - 1,
  ).toISOString()
}
