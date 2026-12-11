// server-strings: staff — staff confirm a waiting registration from the admin
// panel, the payments inbox or the check-in desk
import { APIError, isolateObjectProperty, type PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'
import { lockRow, withTransaction } from '@pravahaone/shared/payload'

import { seatsOf } from '../lib/capacity'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { keepingContext } from './keeping-context'
import { fits, heldSeats, lockEvent } from './registration-placement'

/** What staff are told when a waiting registration no longer fits. */
const FULL_FOR_VOUCH =
  'The event has filled since this registration was made. Put it on the waitlist, or approve it over capacity with a reason.'

/**
 * The locks a payment on a registration takes before it reads the ledger,
 * in the order placement, a change, a cancellation and a vouch take
 * theirs: the event's, then the registration's. Taken the other way round,
 * a payment holding one registration of a split and a change or a
 * cancellation of it holding the event would each wait for the other.
 */
export const lockRegistrationToSettle = async (
  req: PayloadRequest,
  id: number | string,
): Promise<void> => {
  const found = (await req.payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    id,
    overrideAccess: true,
    req,
  })) as Registration
  await lockEvent(req, idOf(found.event))
  await lockRow(req, { collection: REGISTRATIONS_SLUG, id })
}

/**
 * Confirm a registration that waited for a vouch,
 * counting seats: under the event's lock, as placement does, so the count
 * it reads is the count it commits against. Three callers: a member of
 * staff giving their word, with a reason; the payments inbox when an
 * allocation pays what was agreed; and the desk when the money it takes
 * does. If the event has filled meanwhile it
 * refuses, or waitlists the registration when asked to; over capacity
 * stays the approve endpoint's alone. Runs inside the caller's
 * transaction when there is one.
 */
export const confirmWaitingRegistration = async ({
  id,
  reason,
  req,
  waitlistIfFull = false,
}: {
  id: number | string
  /** What stands behind the registration: a person's word, or the payment. */
  reason: string
  req: PayloadRequest
  waitlistIfFull?: boolean
}): Promise<Registration> => {
  const { payload } = req
  if (!reason.trim()) {
    throw new APIError(
      'Say what stands behind this registration; it is recorded on it.',
      400,
    )
  }
  return withTransaction(req, async () => {
    const found = await payload.findByID({
      collection: REGISTRATIONS_SLUG,
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const eventId = idOf(found.event)
    await lockEvent(req, eventId)
    // Read again under the lock: another request may have confirmed it.
    const registration = (await payload.findByID({
      collection: REGISTRATIONS_SLUG,
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Registration
    if (registration.status !== 'pending') {
      throw new APIError(
        'Only a registration waiting for confirmation can be vouched for.',
        409,
      )
    }
    const event = (await payload.findByID({
      collection: EVENTS_SLUG,
      id: eventId,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Event
    const held = await heldSeats({ event, payload, req })
    const sessionIds = (registration.sessions ?? []).map(
      (session) => session.session,
    )
    const room = fits(
      event,
      held,
      sessionIds,
      seatsOf(event, registration.party),
    )
    if (!room && !waitlistIfFull) throw new APIError(FULL_FOR_VOUCH, 409)

    const confirmed = (await keepingContext(req, () =>
      payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        context: { skipRegistrationHooks: true },
        data: room
          ? {
              status: 'confirmed',
              vouch: {
                at: new Date().toISOString(),
                by: req.user?.id ?? null,
                reason: reason.trim(),
              },
            }
          : { status: 'waitlisted' },
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      }),
    )) as Registration
    return confirmed
  })
}
