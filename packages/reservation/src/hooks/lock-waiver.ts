import { APIError } from 'payload'
import type { CollectionBeforeChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { askedWaiver } from '../lib/waiver'
import { eventWaiverFrozen, locationWaiverSetting } from '../server/waiver'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Event } from '../types'

// server-strings: staff — an event's waiver is edited in the admin panel

/**
 * Refuses to change an event's waiver or rule once anyone has accepted its
 * waiver, since the wording was frozen for those registrants and a later reader
 * must see what they accepted. Also refuses to make an event that asked for no
 * waiver ask for one once anyone has registered, by its own terms or by a move
 * to a location that asks for one. New terms need a new event.
 */
export const lockWaiver: CollectionBeforeChangeHook<Event> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || !data || !originalDoc) return data
  const next = {
    location: 'location' in data ? data.location : originalDoc.location,
    waiver: 'waiver' in data ? data.waiver : originalDoc.waiver,
    waiverRule: 'waiverRule' in data ? data.waiverRule : originalDoc.waiverRule,
  }
  const sameTerms =
    idOf(next.waiver) === idOf(originalDoc.waiver) &&
    (next.waiverRule ?? null) === (originalDoc.waiverRule ?? null)
  // A move to another location may bring that location's waiver with it.
  const samePlace =
    String(idOf(next.location)) === String(idOf(originalDoc.location))
  if (sameTerms && samePlace) return data
  if (!sameTerms && (await eventWaiverFrozen(req, originalDoc.id))) {
    throw new APIError(
      "This event's waiver was frozen when the first guest registered and cannot be changed; new terms are a new event.",
      400,
    )
  }
  const asked = async (
    event: Pick<Event, 'location' | 'waiver' | 'waiverRule'>,
  ) => {
    const location = await locationWaiverSetting(req, event.location)
    return askedWaiver({
      documents: [event.waiver, location?.waiver],
      rules: [event.waiverRule, location?.waiverRule],
    })
  }
  if (!(await asked(originalDoc)) && (await asked(next))) {
    const registered = await req.payload.count({
      collection: REGISTRATIONS_SLUG,
      overrideAccess: true,
      req,
      where: { event: { equals: originalDoc.id } },
    })
    if (registered.totalDocs > 0) {
      throw new APIError(
        'Guests have registered for this event without a waiver, so it cannot take one now; new terms are a new event.',
        400,
      )
    }
  }
  return data
}
