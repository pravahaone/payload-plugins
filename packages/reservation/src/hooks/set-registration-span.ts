import type { CollectionBeforeValidateHook } from 'payload'

import type { Registration } from '../types'

/**
 * Sets a registration's `startTime` and `endTime` on every save to the earliest
 * start and latest end of the sessions it attends: what the list sorts by and
 * the self-service deadline is measured from.
 */
export const setRegistrationSpan: CollectionBeforeValidateHook<
  Registration
> = ({ data }) => {
  if (!data || !Array.isArray(data.sessions)) return data

  const sessions = data.sessions as { endTime?: string; startTime?: string }[]
  const starts = sessions
    .map((session) => new Date(session.startTime ?? '').getTime())
    .filter((time) => !Number.isNaN(time))
  const ends = sessions
    .map((session) => new Date(session.endTime ?? '').getTime())
    .filter((time) => !Number.isNaN(time))
  if (starts.length === 0 || ends.length === 0) return data

  return {
    ...data,
    endTime: new Date(Math.max(...ends)).toISOString(),
    startTime: new Date(Math.min(...starts)).toISOString(),
  }
}
