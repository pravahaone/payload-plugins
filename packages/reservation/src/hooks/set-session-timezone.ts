import type { FieldHook } from 'payload'

import { getId } from '@pravahaone/shared'
import { changeZoneKeepingClock } from '@pravahaone/shared/zones'

import { getEventTimezone } from '../server/time-zone'

/**
 * Sets a session time's zone (`startTime_tz`, `endTime_tz`) to the event
 * location's zone, whatever the write gave. A new session's time given in
 * another zone keeps its clock time in the location's zone, since the admin
 * panel gives a new session the app's default zone; so does a saved session's
 * time given in its stored zone after the location changed. A zone newly chosen
 * on a saved session keeps the instant, as does a time given without a zone.
 */
export const setSessionTimezone: FieldHook = async ({
  data,
  field,
  originalDoc,
  req,
  siblingData,
}) => {
  // A location removed (`null`) is not the stored one.
  const location =
    data && 'location' in data ? data.location : originalDoc?.location
  const key = `followPlace:${String(getId(location))}`
  const cached = req.context[key]
  const zone =
    typeof cached === 'string'
      ? cached
      : await getEventTimezone(req.payload, { location }, req)
  req.context[key] = zone
  const name = field.name ?? ''
  const given: unknown = siblingData[name]
  const time = name.replace(/_tz$/, '')
  const instant: unknown = siblingData[time]
  const stored = (
    originalDoc?.sessions as Record<string, unknown>[] | undefined
  )?.find((row) => row.id === siblingData.id)
  const chosen = stored !== undefined && stored[name] !== given
  if (typeof given === 'string' && given !== zone && instant && !chosen) {
    siblingData[time] = changeZoneKeepingClock(
      instant as Date | string,
      given,
      zone,
    ).toISOString()
  }
  return zone
}
