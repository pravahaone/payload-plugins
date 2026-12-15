import type { CollectionAfterChangeHook } from 'payload'

import { SYNC_EVENT_TIMEZONES_TASK } from '../jobs/sync-event-timezones-task'
import type { Location } from '../types'

/**
 * Queues, when a location's time zone is corrected, a job in the save's
 * transaction (`syncEventTimezonesTask`) that moves every session there, past
 * ones included, to the same clock time in the new zone.
 */
export const queueSessionTimezoneSync: CollectionAfterChangeHook<
  Location
> = async ({ doc, operation, previousDoc, req }) => {
  if (operation !== 'update' || doc.timezone === previousDoc?.timezone)
    return doc
  await req.payload.jobs.queue({
    input: { location: String(doc.id) },
    overrideAccess: true,
    req,
    task: SYNC_EVENT_TIMEZONES_TASK,
  } as never)
  return doc
}
