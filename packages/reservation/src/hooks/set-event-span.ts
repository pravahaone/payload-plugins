import type { CollectionBeforeChangeHook } from 'payload'

import type { Event } from '../types'

/**
 * Returns the earliest start and the latest end among the sessions, as ISO
 * strings; `null` where there are none.
 */
const getSpan = (
  sessions:
    | readonly { endTime?: unknown; startTime?: unknown }[]
    | null
    | undefined,
): { endTime: null | string; startTime: null | string } => {
  const starts = (sessions ?? [])
    .map((session) => session.startTime)
    .filter((value): value is string => typeof value === 'string')
    .map((value) => new Date(value).getTime())
  const ends = (sessions ?? [])
    .map((session) => session.endTime)
    .filter((value): value is string => typeof value === 'string')
    .map((value) => new Date(value).getTime())
  return {
    endTime: ends.length ? new Date(Math.max(...ends)).toISOString() : null,
    startTime: starts.length
      ? new Date(Math.min(...starts)).toISOString()
      : null,
  }
}

/**
 * Sets an event's `startTime` and `endTime` from its sessions on every save:
 * the indexed dates lists sort and filter by, the calendar shows and the feed's
 * `pubDate` reads; and `allDay`, whether every session is all-day, by which a
 * list leaves the hours out. Staff edit the sessions, never these fields.
 */
export const setEventSpan: CollectionBeforeChangeHook<Event> = ({ data }) => {
  if (!('sessions' in data)) return data
  const { endTime, startTime } = getSpan(data.sessions)
  data.startTime = startTime
  data.endTime = endTime
  data.allDay =
    Boolean(data.sessions?.length) &&
    data.sessions!.every((session) => session.allDay)
  return data
}
