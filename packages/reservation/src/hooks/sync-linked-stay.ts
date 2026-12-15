import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import {
  cancelLinkedStay,
  ensureLinkedStay,
  queueLinkedStay,
  syncLinkedStayParty,
} from '../server/lodging'
import { EVENTS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/**
 * Syncs the linked stay with its registration on every path: a registration
 * that asked for a bed gets its stay when confirmed, a cancelled registration
 * cancels its stay (freeing the room before the waitlist is promoted), and a
 * changed party is copied to the stay.
 *
 * On create, and when a member's own placement reopens a registration
 * (`context.placingRegistration`), the bed is booked in the same transaction,
 * and no free room refuses the registration. Any other confirmation (a
 * promotion, a vouch, an approval, an edit in the admin panel) queues the bed
 * once, after the write commits (`queueLinkedStay`): a cancellation must not
 * fail on someone else's room, and a failed nested write ends its transaction.
 * When no room is free then, the registration stands and the coordinators are
 * told. `context.skipLinkedStay` marks the stay's own writes back to the
 * registration.
 */
export const syncLinkedStay: CollectionAfterChangeHook<Registration> = async ({
  context,
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (context?.skipLinkedStay) return doc

  if (operation === 'update' && doc.status === 'cancelled') {
    if (previousDoc?.status !== 'cancelled')
      await cancelLinkedStay({
        req: isolateObjectProperty(req, 'context'),
        registration: doc,
      })
    return doc
  }

  if (
    doc.status === 'confirmed' &&
    doc.lodging?.requested &&
    !doc.reservation
  ) {
    if (operation === 'update' && !context?.placingRegistration) {
      // Once, when a confirmed registration first asks for a bed; a later
      // write to one left without a bed does not tell the coordinators again.
      if (
        previousDoc?.status !== 'confirmed' ||
        !previousDoc?.lodging?.requested
      ) {
        await queueLinkedStay({ req, registration: doc })
      }
      return doc
    }
    const eventId = getId(doc.event)
    const event = (await req.payload.findByID({
      collection: EVENTS_SLUG,
      id: eventId,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Event
    const stay = await ensureLinkedStay({
      event,
      req: isolateObjectProperty(req, 'context'),
      registration: doc,
    })
    return stay ? { ...doc, reservation: stay.id } : doc
  }

  if (
    operation === 'update' &&
    doc.reservation &&
    JSON.stringify(doc.party ?? []) !== JSON.stringify(previousDoc?.party ?? [])
  ) {
    await syncLinkedStayParty({
      req: isolateObjectProperty(req, 'context'),
      registration: doc,
    })
  }
  return doc
}
