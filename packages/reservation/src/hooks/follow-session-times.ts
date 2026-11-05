import type { CollectionAfterChangeHook } from 'payload'

import { followEvent } from '../jobs/follow-zone'
import { keepingContext } from '../server/keeping-context'
import type { Event } from '../types'

/**
 * On the events collection: a published save whose session times moved
 * moves its registrations' copies of them (the tickets, the mails, the
 * reminder, the deadline and the desk's check-in gate read those), and
 * mails each guest holding or waiting for a place the new and the old
 * times, once (`followEvent`). It compares the registrations with the
 * event, not the save with the one before, since the previous document a
 * publish sees is the last draft; a save that moved nothing writes and
 * sends nothing. Runs in the save's own transaction, as the waitlist's
 * promotion does, since it reaches one event's registrations only. A zone
 * correction moves them itself and tells no one (`context.followingZone`),
 * and an event called off is cancelled with its registrations instead.
 */
export const followSessionTimes: CollectionAfterChangeHook<Event> = async ({
  context,
  doc,
  operation,
  req,
}) => {
  if (context?.skipRegistrationHooks || context?.followingZone) return doc
  if (operation !== 'update' || doc._status !== 'published' || doc.cancelled)
    return doc
  await keepingContext(req, () => followEvent(doc, req, { tell: true }))
  return doc
}
