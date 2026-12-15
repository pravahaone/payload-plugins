import type { CollectionAfterChangeHook } from 'payload'

import { CANCEL_WITH_EVENT_TASK } from '../jobs/cancel-with-event'
import type { Event } from '../types'

/**
 * Cancels the registrations of a cancelled event through a job queued in the
 * save's transaction (`cancelWithEventTask`), so the save commits at once
 * however many there are. Until the job runs, nobody registers, nobody is
 * promoted from the waitlist and no reminder goes out. An attended registration
 * stays as it is, and restoring the event restores none.
 *
 * Every published save of a cancelled event queues the job, since the previous
 * document a publish sees is the last draft; the job changes nothing when no
 * registration is open.
 */
export const cancelRegistrationsWithEvent: CollectionAfterChangeHook<
  Event
> = async ({ context, doc, operation, req }) => {
  if (context?.skipRegistrationHooks || operation !== 'update') return doc
  if (doc._status !== 'published' || !doc.cancelled) return doc
  await req.payload.jobs.queue({
    input: { event: String(doc.id) },
    overrideAccess: true,
    req,
    task: CANCEL_WITH_EVENT_TASK,
  } as never)
  return doc
}
