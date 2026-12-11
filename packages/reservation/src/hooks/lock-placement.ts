import { APIError } from 'payload'
import type {
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { refuse } from '@pravahaone/shared/payload'

import { seatsOf } from '../lib/capacity'
import { SEAT_HOLDING_STATUSES } from '../lib/registration-status'
import { reasonPastLargestParty, requireNames } from '../server/party'
import {
  fits,
  heldSeats,
  lockEvent,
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
 */
export const lockPlacement: CollectionBeforeChangeHook<Registration> = ({
  context,
  data,
  operation,
  originalDoc,
}) => {
  if (context?.changeRegistration || context?.skipRegistrationHooks) return data
  if (operation !== 'update' || !data) return data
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
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    id: eventId,
    overrideAccess: true,
    req,
  })) as Event
  await lockEvent(req, event.id)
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
