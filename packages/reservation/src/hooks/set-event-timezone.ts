import type { FieldHook } from 'payload'

import { changeZoneKeepingClock } from '@pravahaone/shared/zones'

import { getSavedEventTimezone } from '../server/time-zone'
import { isSavedAllDay } from './set-all-day-session'

/**
 * Sets the zone of an event's time (a session's `startTime_tz` and
 * `endTime_tz`, and `registrationOpensAt_tz` and `registrationClosesAt_tz`) to
 * the event location's zone, whatever the write gave. A new time given in
 * another zone keeps its clock time in the location's zone, since the admin
 * panel gives a new time the app's default zone; so does a saved time given in
 * its stored zone after the location changed. A zone newly chosen for a saved
 * time keeps the instant, as does a time given without a zone. An all-day
 * session's times are set from its days (`setAllDayTime`).
 */
export const setEventTimezone: FieldHook = async (args) => {
  const { field, originalDoc, path, siblingData } = args
  const zone = await getSavedEventTimezone(args)
  if (path.length > 1 && isSavedAllDay(args)) return zone
  const name = field.name ?? ''
  const given: unknown = siblingData[name]
  const time = name.replace(/_tz$/, '')
  const instant: unknown = siblingData[time]
  const stored: Record<string, unknown> | undefined =
    path.length === 1
      ? originalDoc
      : (originalDoc?.sessions as Record<string, unknown>[] | undefined)?.find(
          (row) => row.id === siblingData.id,
        )
  const chosen = Boolean(stored?.[time]) && stored?.[name] !== given
  if (typeof given === 'string' && given !== zone && instant && !chosen) {
    siblingData[time] = changeZoneKeepingClock(
      instant as Date | string,
      given,
      zone,
    ).toISOString()
  }
  return zone
}
