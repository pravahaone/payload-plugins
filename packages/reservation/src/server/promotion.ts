import { isolateObjectProperty, type PayloadRequest } from 'payload'

import { countSeats } from '../lib/capacity'
import { isAwaitingVouch } from '../lib/pricing'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { canSeatPartyAtEvent, getHeldSeats } from './registration-placement'

/** Why a registration left the waitlist, recorded on it. */
export const PROMOTION_REASONS = {
  cancellation:
    'Promoted from the waitlist after a cancellation freed capacity.',
  capacity: 'Promoted from the waitlist after the capacity was raised.',
  change:
    'Promoted from the waitlist after a changed registration freed capacity.',
} as const

/**
 * Promotes an event's waitlist: its waitlisted registrations in the order they
 * came, each confirmed when its party fits every session it asked for (or made
 * `pending` where its price asks for a vouch and it still owes), the seats
 * counted once with each confirmed party added. Returns how many were promoted.
 *
 * Runs on the caller's request, inside the transaction that freed or raised the
 * capacity, where the event is already locked: by its own update, by
 * `lockEvent`, or before a cancellation by `lockEventOnRelease`. A placement at
 * the same moment waits, then counts the promoted seats. Each promoted member
 * is emailed; a failed email is logged and does not undo the promotion. A run
 * that finds nothing that fits changes nothing, so any write that might have
 * freed seats may call it.
 */
export const promoteWaitlistFor = async ({
  eventId,
  reason,
  req,
}: {
  eventId: number | string
  reason: (typeof PROMOTION_REASONS)[keyof typeof PROMOTION_REASONS]
  req: PayloadRequest
}): Promise<number> => {
  const { payload } = req
  const waitlisted = await payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    sort: 'createdAt',
    where: {
      and: [
        { event: { equals: eventId } },
        { status: { equals: 'waitlisted' } },
      ],
    },
  })
  if (waitlisted.docs.length === 0) return 0

  const event = (await payload.findByID({
    collection: EVENTS_SLUG,
    id: eventId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Event
  // A cancelled event promotes no one; its registrations are being cancelled
  // with it (`cancelRegistrationsWithEvent`).
  if (event.cancelled) return 0

  const held = await getHeldSeats({ event, payload, req })
  let promoted = 0
  for (const candidate of waitlisted.docs as Registration[]) {
    const sessionIds = (candidate.sessions ?? []).map((s) => s.session)
    const guests = countSeats(event, candidate.party)
    if (!canSeatPartyAtEvent(event, held, sessionIds, guests)) continue

    // Where the price asks for a vouch, a freed place is offered as a free
    // one is: the registration waits, holding no seat.
    const status = isAwaitingVouch(event.pricing, candidate.payment)
      ? 'pending'
      : 'confirmed'
    await payload.update({
      collection: REGISTRATIONS_SLUG,
      id: candidate.id,
      context: { skipRegistrationHooks: true },
      data: { overrideReason: reason, status },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    if (status === 'confirmed') {
      for (const id of sessionIds) held.set(id, (held.get(id) ?? 0) + guests)
    }
    promoted += 1
  }
  return promoted
}
