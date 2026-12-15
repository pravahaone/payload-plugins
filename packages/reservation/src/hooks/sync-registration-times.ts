import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { syncRegistrationSessions } from '../jobs/sync-event-timezones-task'
import type { Event } from '../types'

/**
 * Syncs the registrations' copies of an event's session times after a published
 * save moved them (tickets, emails, reminders, deadlines and the check-in desk
 * read those), and emails each guest holding or waiting for a place the new and
 * old times, once (`syncRegistrationSessions`). Runs in the save's transaction.
 *
 * It compares the registrations with the event, not the save with the one
 * before, since the previous document a publish sees is the last draft. A time
 * zone correction moves them itself and tells no one (`context.followingZone`),
 * and a cancelled event cancels its registrations instead.
 */
export const syncRegistrationTimes: CollectionAfterChangeHook<Event> = async ({
  context,
  doc,
  operation,
  req,
}) => {
  if (context?.skipRegistrationHooks || context?.followingZone) return doc
  if (operation !== 'update' || doc._status !== 'published' || doc.cancelled)
    return doc
  await syncRegistrationSessions(doc, isolateObjectProperty(req, 'context'), {
    tell: true,
  })
  return doc
}
