import { isolateObjectProperty, type PayloadRequest } from 'payload'

import { stripeConfigured, stripeOf } from '@pravahaone/payload-payment/stripe'
import { idOf } from '@pravahaone/shared'
import {
  refuse,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  overridesAt,
  checkInGuestsAnywhere,
  checkInGuestsAt,
} from '../access/predicates'
import { resolveRegistrationDeadlineHours } from '../hooks/resolve-deadline'
import { seatsOf } from '../lib/capacity'
import {
  awaitsVouch,
  PricingError,
  quote,
  unitMultiplier,
} from '../lib/pricing'
import { withinSelfServiceWindow } from '../lib/window'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { REGISTRANT } from './check-in'
import { keepingContext } from './keeping-context'
import { syncLinkedStayNights } from './lodging'
import { reasonPastLargestParty, requireNames, type PartyInput } from './party'
import { promoteWaitlistFor, PROMOTION_REASONS } from './promotion'
import {
  fits,
  heldSeats,
  lockEvent,
  selectSessions,
  snapshotSessions,
} from './registration-placement'
import { queueReminder } from './reminder'

/** What the member is told when their extra person does not fit. */
export const FULL_FOR_MEMBER = 'The hall is full for one more; ask at the desk.'

/** What the desk is told when a change needs an editor's reason. */
export const FULL_FOR_CHECK_IN =
  'This change goes over capacity; an editor or an admin makes it, with a reason.'

/**
 * The one audited way a registration's sessions or party change after
 * placement, by its guest only outside the self-service deadline: the
 * registration is re-placed
 * under the event's lock with the new session set and the new party,
 * the seats it holds itself left out of the count. It fits, or it does
 * not: a member's change that does not fit is refused outright, never
 * half-waitlisted. The desk (any staff) may make a change that fits for
 * anyone, and staff who may change bookings go through capacity with a
 * reason, recorded as `overrideReason` like an approval. A waitlisted
 * registration that now fits is confirmed. Sessions and party rows that
 * already have check-in rows cannot be taken away. The price is
 * re-quoted for the new head count when the event's price is fixed and
 * no staff discount stands; what is owing follows from `amountPaid`. A
 * change that gives seats back promotes the waitlist; a change of
 * sessions re-queues the reminder.
 */
export const changeRegistration = async ({
  id,
  party,
  reason,
  req,
  sessionIds,
}: {
  id: number | string
  /**
   * The whole party as it should be; members with an `id` are kept, others
   * are new. Absent: unchanged.
   */
  party?: PartyInput[]
  /** Staff's reason for going over capacity; ignored for a member. */
  reason?: string
  req: PayloadRequest
  /** The sessions as they should be. Absent: unchanged. */
  sessionIds?: readonly string[]
}): Promise<Registration> => {
  const { payload } = req
  const user = requireUser(req, 'reservation.refusals.signInRequired')
  const { changed, supersededCheckout } = await withTransaction(
    req,
    async () => {
      const registration = (await payload
        .findByID({
          collection: REGISTRATIONS_SLUG,
          id,
          depth: 0,
          overrideAccess: true,
          req,
        })
        .catch(() => null)) as null | Registration
      if (!registration)
        throw refuse(
          404,
          'reservation.refusals.registrationNotFound',
          'Registration not found.',
        )
      // Whoever looks after bookings acts on anyone's registration, an event
      // coordinator past capacity at their locations' events, and the desk
      // on any at the events whose desk it works.
      const overrides = await overridesAt(req, registration.event)
      const desk =
        overrides ||
        (checkInGuestsAnywhere(req) &&
          (await checkInGuestsAt(req, registration.event)))
      const ownerId =
        typeof registration.customer === 'object' && registration.customer
          ? registration.customer.id
          : registration.customer
      if (!desk && String(ownerId) !== String(user.id)) {
        throw refuse(
          404,
          'reservation.refusals.registrationNotFound',
          'Registration not found.',
        )
      }
      if (registration.status === 'cancelled') {
        throw refuse(
          409,
          'reservation.refusals.registrationCancelled',
          'This registration is cancelled; register again instead.',
        )
      }
      // The guest's own change is held to the self-service deadline, as
      // their cancellation is; staff and the desk are not.
      if (!desk) {
        const hours = await resolveRegistrationDeadlineHours({
          data: registration,
          req,
        })
        if (!withinSelfServiceWindow(registration.startTime ?? '', hours)) {
          throw refuse(
            400,
            'reservation.refusals.tooLateToChangeRegistration',
            `Changes to this registration require at least ${hours} hours notice before the event starts.`,
            { hours },
          )
        }
      }
      const eventId = idOf(registration.event)
      await lockEvent(req, eventId)
      const event = (await payload.findByID({
        collection: EVENTS_SLUG,
        id: eventId,
        depth: 0,
        overrideAccess: true,
        req,
      })) as Event

      const selected = selectSessions(
        event,
        sessionIds ??
          (registration.sessions ?? []).map((session) => session.session),
      )
      const nextParty = party ?? (registration.party ?? []).map(bareRow)
      const guestCount = nextParty.length + 1
      if (party) await requireNames(req, event, party)

      // Nothing that has a check-in can be removed.
      const keptSessions = new Set(selected.map((session) => session.id ?? ''))
      const keptRows = new Set([
        REGISTRANT,
        ...nextParty.map((row) => row.id).filter(Boolean),
      ])
      const stranded = (registration.checkIns ?? []).find(
        (row) =>
          !keptSessions.has(row.session) ||
          !keptRows.has(row.partyMember ?? REGISTRANT),
      )
      if (stranded) {
        throw refuse(
          409,
          'reservation.refusals.checkedInAlready',
          `${stranded.name} is already checked in for a session this change drops; undo that check-in first.`,
          { name: stranded.name },
        )
      }

      // Does the new shape fit, with this registration's own seats set aside?
      const held = await heldSeats({ event, payload, req })
      if (
        registration.status === 'confirmed' ||
        registration.status === 'attended'
      ) {
        for (const attended of registration.sessions ?? []) {
          held.set(
            attended.session,
            (held.get(attended.session) ?? 0) -
              seatsOf(event, registration.party),
          )
        }
      }
      const fitting = fits(
        event,
        held,
        selected.map((session) => session.id ?? ''),
        seatsOf(event, nextParty),
      )
      const amountAgreed = requote(event, registration, {
        guestCount,
        sessions: selected.length,
      })
      let status = registration.status
      let overrideReason = registration.overrideReason ?? null
      // A party that grows is held to the event's limit; one staff already let
      // past it keeps its size.
      if (guestCount > (registration.guestCount ?? 1)) {
        overrideReason =
          reasonPastLargestParty({
            event,
            guestCount,
            payload,
            reason,
            staff: desk,
          }) ?? overrideReason
      }
      if (!fitting) {
        if (!desk) {
          throw refuse(409, 'reservation.refusals.full', FULL_FOR_MEMBER)
        }
        if (!overrides) {
          throw refuse(
            403,
            'reservation.refusals.checkIn.overCapacity',
            FULL_FOR_CHECK_IN,
          )
        }
        const why = reason?.trim()
        if (!why) {
          throw refuse(
            400,
            'reservation.refusals.checkIn.reasonNeeded',
            'This change goes over capacity; a reason is required and is recorded on the registration.',
          )
        }
        overrideReason = why
        if (status === 'waitlisted' || status === 'pending')
          status = 'confirmed'
      } else if (status === 'waitlisted') {
        // A freed place is held as a promotion holds it: pending where the
        // event asks for a vouch or a payment first.
        status = awaitsVouch(event.pricing, {
          ...registration.payment,
          amountAgreed,
        })
          ? 'pending'
          : 'confirmed'
      }
      // A bank debit in flight was taken against the price as it stands; a
      // change that moves the price waits until it clears or is returned.
      if (
        amountAgreed !== (registration.payment?.amountAgreed ?? 0) &&
        registration.payment?.status === 'processing'
      ) {
        throw refuse(
          409,
          'reservation.refusals.paymentProcessing',
          'A payment for this registration is still being processed.',
        )
      }
      const supersededCheckout =
        amountAgreed !== (registration.payment?.amountAgreed ?? 0) &&
        registration.payment?.status === 'due' &&
        registration.payment.checkoutId
          ? registration.payment.checkoutId
          : null

      const changed = (await keepingContext(req, () =>
        payload.update({
          collection: REGISTRATIONS_SLUG,
          id: registration.id,
          context: { changeRegistration: true, skipRegistrationHooks: true },
          data: {
            overrideReason,
            // The rows are the site's party rows; their account is an id.
            party: nextParty as never,
            payment: {
              amountAgreed,
              ...(supersededCheckout ? { checkoutId: null } : {}),
            },
            sessions: snapshotSessions(selected),
            status,
          },
          depth: 1,
          overrideAccess: true,
          req: isolateObjectProperty(req, 'context'),
        }),
      )) as Registration

      const sessionsChanged =
        JSON.stringify(selected.map((session) => session.id)) !==
        JSON.stringify(
          (registration.sessions ?? []).map((session) => session.session),
        )
      // The bed follows the sessions; no room for the new nights refuses
      // the change.
      if (sessionsChanged) {
        await syncLinkedStayNights({ event, req, registration: changed })
      }
      const freed =
        (registration.status === 'confirmed' ||
          registration.status === 'attended') &&
        (guestCount < (registration.guestCount ?? 1) || sessionsChanged)
      if (freed) {
        await promoteWaitlistFor({
          eventId,
          reason: PROMOTION_REASONS.change,
          req,
        })
      }
      if (changed.status === 'confirmed' && sessionsChanged) {
        await queueReminder({ payload, req, registration: changed })
      }
      return { changed, supersededCheckout }
    },
  )

  // The old checkout session priced the old party and sessions; expire it so
  // a stale tab cannot pay the wrong amount. Best effort, outside the
  // transaction.
  if (supersededCheckout && stripeConfigured(req.payload)) {
    await stripeOf(req.payload)
      .checkout.sessions.expire(supersededCheckout)
      .catch(() => undefined)
  }
  return changed
}

/**
 * Returns a stored party member as the update takes it back: its id and values,
 * nothing populated.
 */
const bareRow = (
  row: NonNullable<Registration['party']>[number],
): PartyInput => ({
  ageGroup: row.ageGroup,
  gender: row.gender ?? undefined,
  id: String(row.id),
  name: row.name ?? undefined,
  needsBed: Boolean(row.needsBed),
})

/**
 * The agreed amount for the new head count and sessions. A fixed price is
 * re-quoted; a sliding scale or a donation is re-quoted from the per-unit
 * amount the guest chose, read back from what was agreed; a registration
 * with a staff discount, or a choice that no longer divides, keeps its
 * amount for staff to revisit.
 */
const requote = (
  event: Event,
  registration: Registration,
  { guestCount, sessions }: { guestCount: number; sessions: number },
): number => {
  const agreed = registration.payment?.amountAgreed ?? 0
  const pricing = event.pricing
  if (
    !pricing ||
    pricing.mode === 'free' ||
    registration.payment?.discountReason
  ) {
    return agreed
  }
  try {
    if (pricing.mode === 'fixed') {
      return quote(pricing, { guestCount, sessions })
    }
    const before = unitMultiplier(pricing.unit, {
      guestCount: registration.guestCount ?? 1,
      nights: 1,
      sessions: Math.max(1, registration.sessions?.length ?? 1),
    })
    if (before <= 0 || agreed % before !== 0) return agreed
    return quote(pricing, { chosen: agreed / before, guestCount, sessions })
  } catch (error) {
    if (error instanceof PricingError) return agreed
    throw error
  }
}
