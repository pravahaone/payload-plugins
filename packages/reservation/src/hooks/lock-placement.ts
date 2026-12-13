import { APIError } from 'payload'
import type {
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionBeforeValidateHook,
  PayloadRequest,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { refuse } from '@pravahaone/shared/payload'

import { looksAfterBooking } from '../access/predicates'
import { seatsOf } from '../lib/capacity'
import { SEAT_HOLDING_STATUSES } from '../lib/registration-status'
import { reasonPastLargestParty, requireNames } from '../server/party'
import {
  fits,
  heldSeats,
  lockEvent,
  refuseCalledOff,
  selectSessions,
  snapshotSessions,
} from '../server/registration-placement'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

type Row = Record<string, unknown>

/** The rows compared by what they say, not by ids or populated shapes. */
const shape = (rows: unknown): string =>
  JSON.stringify(
    (Array.isArray(rows) ? (rows as Row[]) : []).map((row) => ({
      ageGroup: row.ageGroup ?? null,
      gender: row.gender ?? null,
      name: row.name ?? null,
      needsBed: Boolean(row.needsBed),
      session: row.session ?? null,
    })),
  )

/**
 * A registration's sessions and party change through the change
 * endpoint and nothing else: that path
 * counts capacity, re-quotes the price, keeps the check-in rows
 * consistent and records a reason when staff go over. A hand edit in the
 * admin or a member's PATCH is refused, whoever makes it; a create is
 * held to the placement by `holdCreateToPlacement`. The module's
 * own writes pass with `context.changeRegistration`; its other internal
 * writes (a reopening, an attach) pass with `skipRegistrationHooks`.
 *
 * Its event never changes: its sessions are that event's and its seats
 * are counted there, so a move would free a seat without letting that
 * event's waitlist in and leave a guest in another event's list that its
 * counts leave out. A guest who goes to another event cancels this
 * registration and registers there.
 */
export const lockPlacement: CollectionBeforeChangeHook<Registration> = ({
  context,
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (context?.changeRegistration || context?.skipRegistrationHooks) return data
  if (operation !== 'update' || !data) return data
  if (
    'event' in data &&
    String(idOf(data.event)) !== String(idOf(originalDoc?.event))
  ) {
    // server-string: only staff reach this; a member's edit of anything but a cancellation is refused by `memberEditsOnly`
    throw new APIError(
      req.t('reservation:registrations.eventFixed' as never),
      400,
    )
  }
  for (const field of ['sessions', 'party'] as const) {
    if (field in data && shape(data[field]) !== shape(originalDoc?.[field])) {
      // server-string: a write no page makes; the pages change a registration through the change action
      throw new APIError(
        `The ${field} of a registration change through the change action, which checks capacity and the price; not by editing the record.`,
        400,
      )
    }
  }
  return data
}

/**
 * A registration made through the collection rather than by the placement
 * (one whoever looks after bookings enters in the admin, a hosted guest's
 * among them) is held to the placement's rules, under the event's lock:
 * its sessions are the event's, each named once and every one where the
 * event is attended whole, copied with the event's times; its party within
 * the event's limit, or past it with a reason recorded; a member's one
 * registration per event; and a status that holds a seat only where the
 * party fits every session, or with a reason for going over. Runs before
 * the span is derived from the sessions. The module's own writes, and an
 * import that passes the same flag, pass with `skipRegistrationHooks`.
 */
export const holdCreateToPlacement: CollectionBeforeValidateHook<
  Registration
> = async ({ context, data, operation, req }) => {
  const eventId = idOf(data?.event)
  // One with no event is refused by the field's own validation.
  if (
    operation !== 'create' ||
    context?.skipRegistrationHooks ||
    !data ||
    !eventId
  )
    return data
  await lockEvent(req, eventId)
  if (data.status !== 'cancelled') await refuseCalledOff(req, eventId)
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    id: eventId,
    overrideAccess: true,
    req,
  })) as Event
  const selected = selectSessions(
    event,
    (data.sessions ?? []).map((row) => row.session),
  )
  const guestCount = (data.party?.length ?? 0) + 1
  await requireNames(req, event, data.party ?? [])
  const overrideReason =
    reasonPastLargestParty({
      event,
      guestCount,
      payload: req.payload,
      reason: data.overrideReason,
      staff: true,
    }) ??
    data.overrideReason ??
    null
  const customer = idOf(data.customer)
  if (customer) {
    const { totalDocs } = await req.payload.count({
      collection: REGISTRATIONS_SLUG,
      overrideAccess: true,
      req,
      where: {
        and: [
          { event: { equals: event.id } },
          { customer: { equals: customer } },
        ],
      },
    })
    if (totalDocs > 0) {
      throw refuse(
        409,
        'reservation.refusals.alreadyRegistered',
        'You are already registered for this event. Change that registration, or cancel it to start again.',
      )
    }
  }
  if (
    SEAT_HOLDING_STATUSES.includes(data.status ?? 'pending') &&
    !overrideReason &&
    !fits(
      event,
      await heldSeats({ event, payload: req.payload, req }),
      selected.map((session) => session.id ?? ''),
      seatsOf(event, data.party),
    )
  ) {
    // server-string: only staff reach this; a member's request is waitlisted
    throw new APIError(
      req.t('reservation:registrations.createOverCapacity' as never),
      409,
    )
  }
  return { ...data, overrideReason, sessions: snapshotSessions(selected) }
}

/** Where `holdConfirmToCapacity` keeps, per event, whom it let in on this request. */
const CONFIRMED_BY_HAND = 'confirmedByHand'

/**
 * Refuses to confirm a registration by hand where its party does not fit.
 *
 * Runs on an update that moves a registration into a status that holds a
 * seat (from `waitlisted`, `pending` or `cancelled`), and counts under the
 * event's lock, as placement and the waitlist's promotion do. A write that
 * records a new `overrideReason` passes; a reason already on the
 * registration, which an admin form sends back, is not a new one. The
 * plugin's own writes pass with `skipRegistrationHooks`.
 */
export const holdConfirmToCapacity: CollectionBeforeValidateHook<
  Registration
> = async ({ context, data, operation, originalDoc, req }) => {
  // Payload's dry run (`validate`) opens no transaction to lock in.
  if (
    operation !== 'update' ||
    context?.skipRegistrationHooks ||
    !data?.status ||
    !originalDoc ||
    !SEAT_HOLDING_STATUSES.includes(data.status) ||
    SEAT_HOLDING_STATUSES.includes(originalDoc.status)
  )
    return data
  // A member's own edit to anything but a cancellation is refused by
  // `memberEditsOnly`, in words for a member.
  if (req.user && !looksAfterBooking(req, originalDoc)) return data
  const eventId = idOf(originalDoc.event)
  if (!eventId) return data
  await lockEvent(req, eventId)
  await refuseCalledOff(req, eventId)
  // Read again under the lock: a seat taken since is counted already.
  const current = (await req.payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    id: originalDoc.id,
    overrideAccess: true,
    req,
    select: { party: { ageGroup: true }, sessions: true, status: true },
  })) as Pick<Registration, 'party' | 'sessions' | 'status'>
  if (SEAT_HOLDING_STATUSES.includes(current.status)) return data
  const reason = data.overrideReason?.trim()
  if (reason && reason !== (originalDoc.overrideReason ?? '').trim()) {
    return data
  }
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    id: eventId,
    overrideAccess: true,
    req,
  })) as Event
  // A bulk edit updates its documents in one transaction, which the event's
  // lock does not keep apart, so those let in earlier are counted from here.
  const byEvent = (context[CONFIRMED_BY_HAND] ??= {}) as Record<
    string,
    { ids: (number | string)[]; seats: Map<string, number> }
  >
  const granted = (byEvent[String(eventId)] ??= { ids: [], seats: new Map() })
  const held = await heldSeats({
    event,
    excluding: granted.ids,
    payload: req.payload,
    req,
  })
  for (const [session, seats] of granted.seats) {
    held.set(session, (held.get(session) ?? 0) + seats)
  }
  const sessionIds = (current.sessions ?? []).map((row) => row.session)
  const seats = seatsOf(event, current.party)
  if (!fits(event, held, sessionIds, seats)) {
    // server-string: only staff and the app's own writes reach this
    throw new APIError(
      req.t('reservation:registrations.confirmOverCapacity' as never),
      409,
    )
  }
  granted.ids.push(originalDoc.id)
  for (const session of sessionIds) {
    granted.seats.set(session, (granted.seats.get(session) ?? 0) + seats)
  }
  return data
}

/**
 * Takes the event's lock first on a staff save from the admin panel that
 * cancels a registration or moves it into a status that holds a seat, so
 * the save takes the event's lock and then the registration's, in the
 * order every write that takes both does.
 *
 * Runs before `refuseStaleSaves`, which locks the registration's row when
 * the save sends `updatedAt`; those two status changes then take the
 * event's (`lockEventOnRelease`, `holdConfirmToCapacity`). Taken the other
 * way round, such a save and an approval of the same registration would
 * each hold the lock the other waits for.
 */
export const lockEventBeforeRow: CollectionBeforeOperationHook = async (
  asked,
) => {
  // Payload's type marks one operation of its union deprecated.
  const { args, operation, overrideAccess, req } = asked as unknown as {
    args: { data?: { status?: unknown; updatedAt?: unknown }; id?: unknown }
    operation: string
    overrideAccess?: boolean
    req: PayloadRequest
  }
  const { data, id } = args
  // The same saves `refuseStaleSaves` locks the row for.
  if (
    operation !== 'update' ||
    overrideAccess ||
    (typeof id !== 'number' && typeof id !== 'string') ||
    typeof data?.updatedAt !== 'string' ||
    typeof data.status !== 'string' ||
    !(await req.transactionID)
  )
    return
  const stored = (await req.payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
    select: { event: true, status: true },
  })) as null | Pick<Registration, 'event' | 'status'>
  const eventId = idOf(stored?.event)
  if (!stored || eventId === undefined) return
  const to = data.status as Registration['status']
  const cancels = to === 'cancelled' && stored.status !== 'cancelled'
  const takesSeat =
    SEAT_HOLDING_STATUSES.includes(to) &&
    !SEAT_HOLDING_STATUSES.includes(stored.status)
  if (cancels || takesSeat) await lockEvent(req, eventId)
}
