import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import {
  cancelLinkedStay,
  ensureLinkedStay,
  queueLinkedStay,
  syncLinkedStayParty,
} from '../server/lodging'
import { EVENTS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/**
 * The linked stay follows the registration, on whichever path changed
 * it: a registration that asked for a bed gets its stay when it is
 * confirmed, a cancelled registration cancels its stay, which frees the
 * room before the waitlist is promoted, and a changed party is copied to
 * the stay. When the registration is created, and when a member's own
 * placement reopens one (`context.placingRegistration`), the bed is
 * booked in the same transaction and no free room refuses the
 * registration, since the bed was asked for with it. Any other way a registration is confirmed (a promotion, a vouch,
 * an approval, a hand edit in the admin) queues the bed to be booked
 * after the write commits (`queueLinkedStay`), once: a cancellation must
 * not fail on someone else's room, and a nested write that fails ends the
 * transaction it runs in, so it cannot be caught and carried on from.
 * When no room is free then, the registration stands without one and the
 * coordinators are told. `context.skipLinkedStay` is for the stay's own writes back to
 * the registration. The stay's writes keep their context to themselves,
 * so the registration's later hooks read their own.
 */
export const linkedStayFollows: CollectionAfterChangeHook<
  Registration
> = async ({ context, doc, operation, previousDoc, req }) => {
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
      // Once, when the registration comes to ask for a bed while
      // confirmed; a later write to one that stood without a bed does not
      // ask the coordinators again.
      if (
        previousDoc?.status !== 'confirmed' ||
        !previousDoc?.lodging?.requested
      ) {
        await queueLinkedStay({ req, registration: doc })
      }
      return doc
    }
    const eventId = idOf(doc.event)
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
