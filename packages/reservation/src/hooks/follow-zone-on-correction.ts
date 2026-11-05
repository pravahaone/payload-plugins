import type { CollectionAfterChangeHook } from 'payload'

import { FOLLOW_ZONE_TASK } from '../jobs/follow-zone'
import type { Location } from '../types'

/**
 * On the locations collection: a corrected zone moves every session at the
 * place to the same clock in it, past ones included, by a job queued in the
 * save's own transaction (`followZoneTask`).
 */
export const followZoneOnCorrection: CollectionAfterChangeHook<
  Location
> = async ({ doc, operation, previousDoc, req }) => {
  if (operation !== 'update' || doc.timeZone === previousDoc?.timeZone)
    return doc
  await req.payload.jobs.queue({
    input: { location: String(doc.id) },
    overrideAccess: true,
    req,
    task: FOLLOW_ZONE_TASK,
  } as never)
  return doc
}
