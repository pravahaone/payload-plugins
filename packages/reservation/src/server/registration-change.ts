import { isolateObjectProperty, type PayloadRequest } from 'payload'

import type { Fact } from '@pravahaone/payload-messaging/email'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { stripeConfigured, stripeOf } from '@pravahaone/payload-payment/stripe'
import { formattingLocale, idOf, siteCountryOf } from '@pravahaone/shared'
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
import { sendCancellationNotice } from '../email/cancellation-notice'
import { resolveRegistrationDeadlineHours } from '../hooks/resolve-deadline'
import { seatsOf } from '../lib/capacity'
import {
  awaitsVouch,
  PricingError,
  quote,
  unitMultiplier,
} from '../lib/pricing'
import { withinSelfServiceWindow } from '../lib/window'
import { currencyOf } from '../options'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { REGISTRANT } from './check-in'
import { storedPagePaidAndUnrecorded } from './checkout'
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
import { cancelledBy, staffToTell } from './staff-to-tell'

/** What the member is told when their extra person does not fit. */
export const FULL_FOR_MEMBER = 'The hall is full for one more; ask at the desk.'

/** What the desk is told when a change needs an editor's reason. */
export const FULL_FOR_CHECK_IN =
  'This change goes over capacity; an editor or an admin makes it, with a reason.'

/** The refusal of a change to a registration that is cancelled. */
const cancelledAlready = () =>
  refuse(
    409,
    'reservation.refusals.registrationCancelled',
    'This registration is cancelled; register again instead.',
  )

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
 * already have check-in rows cannot be taken away. The amount agreed
 * follows the new head count and sessions (`requote`); what is owing
 * follows from `amountPaid`. A change that lowers the price below what
 * was paid tells staff what is owed back, since nothing refunds it. A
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
      let registration = (await payload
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
      const ownerId = idOf(registration.customer)
      if (!desk && String(ownerId) !== String(user.id)) {
        throw refuse(
          404,
          'reservation.refusals.registrationNotFound',
          'Registration not found.',
        )
      }
      if (registration.status === 'cancelled') throw cancelledAlready()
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
      // Read again under the lock, which a cancellation takes too: the
      // write below is worked out from the registration as it is now.
      registration = (await payload.findByID({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        depth: 0,
        overrideAccess: true,
        req,
      })) as Registration
      if (registration.status === 'cancelled') throw cancelledAlready()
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
      // So does a page the guest has paid whose payment is not recorded
      // yet: it cannot be closed, and the price it paid is not known to be
      // owed until Stripe's event records it.
      if (
        supersededCheckout &&
        (await storedPagePaidAndUnrecorded(req, registration.payment))
      ) {
        throw refuse(
          409,
          'reservation.refusals.paymentProcessing',
          'A payment for this registration is still being processed.',
        )
      }

      const changed = (await payload.update({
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
            // One booked free and priced since is paid as the price says.
            ...(amountAgreed > 0 && !registration.payment?.settlement
              ? { settlement: event.pricing?.settlement ?? 'on-arrival' }
              : {}),
          },
          sessions: snapshotSessions(selected),
          status,
        },
        depth: 1,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      })) as Registration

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
        (seatsOf(event, nextParty) < seatsOf(event, registration.party) ||
          sessionsChanged)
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
      await tellStaffOfMoneyOwedBack({
        before: registration,
        changed,
        event,
        req,
      })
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
 * Tells staff when a change leaves a registration holding more than it now
 * owes: the amount agreed before and now, what was paid, and what is owed back,
 * since nothing refunds it automatically. Only a change that lowered the price
 * sends it. Written in English, as the admin panel is, to whom
 * `notify.bookings` returns for the event's location, except whoever made the
 * change; sent once the change's transaction commits. A failed email is logged
 * and never undoes the change.
 */
const tellStaffOfMoneyOwedBack = async ({
  before,
  changed,
  event,
  req,
}: {
  before: Registration
  changed: Registration
  event: Event
  req: PayloadRequest
}): Promise<void> => {
  const agreedBefore = before.payment?.amountAgreed ?? 0
  const agreed = changed.payment?.amountAgreed ?? 0
  const paid = changed.payment?.amountPaid ?? 0
  if (agreed >= agreedBefore || paid <= agreed) return
  try {
    const { payload } = req
    const money = (amount: number) =>
      formatAmount(
        amount,
        currencyOf(changed.payment, payload),
        formattingLocale('en', siteCountryOf(payload)),
      )
    const was = (then: string, now: string) =>
      then === now ? now : `${now} (was ${then})`
    const member =
      typeof changed.customer === 'object' && changed.customer
        ? changed.customer
        : null
    const guestName = member
      ? member.name || member.email
      : [changed.guest?.honorific, changed.guest?.name]
          .filter(Boolean)
          .join(' ') || 'A guest'
    const email = member?.email ?? changed.guest?.email
    const owedBack = money(paid - agreed)
    const facts: Fact[] = [
      { label: 'Guest', value: guestName },
      ...(email ? [{ label: 'Email', value: email }] : []),
      { label: 'Event', value: event.title },
      {
        label: 'Places',
        value: was(
          String(before.guestCount ?? 1),
          String(changed.guestCount ?? 1),
        ),
      },
      { label: 'Agreed', value: was(money(agreedBefore), money(agreed)) },
      { label: 'Paid', value: money(paid) },
      { label: 'Owed back', value: owedBack },
      {
        label: 'Changed by',
        value: cancelledBy(req, idOf(changed.customer)),
      },
    ]
    await sendCancellationNotice({
      collection: REGISTRATIONS_SLUG,
      facts,
      heading: 'A registration owes less than was paid',
      id: changed.id,
      intro: `${guestName}'s registration for ${event.title} was changed and now costs less than was paid: ${owedBack} is owed back.`,
      notes: [
        'Nothing has been refunded. Refund the difference the way it was paid, in the Stripe Dashboard for a card payment.',
      ],
      payload,
      recipients: await staffToTell({
        about: 'bookings',
        except: (req.user as null | { email?: null | string })?.email,
        locationId: idOf(event.location),
        req,
      }),
      req,
      subject: `Money owed back: ${guestName}, ${event.title}`,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell staff of money owed back',
      registrationId: String(changed.id),
    })
  }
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
 * The agreed amount for the new head count and sessions. Units already
 * booked keep the amount agreed for them, whatever the price is now: a
 * change that leaves the units as they were keeps the amount. Under a
 * fixed price, each unit added is charged at today's price and each unit
 * taken away gives back what one was booked at. A sliding scale or a
 * donation is re-quoted from the per-unit amount the guest chose, read
 * back from what was agreed. A registration with a staff discount, or an
 * amount that no longer divides, keeps its amount for staff to revisit.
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
  const before = unitMultiplier(pricing.unit, {
    guestCount: registration.guestCount ?? 1,
    nights: 1,
    sessions: Math.max(1, registration.sessions?.length ?? 1),
  })
  const after = unitMultiplier(pricing.unit, {
    guestCount,
    nights: 1,
    sessions,
  })
  if (after === before) return agreed
  try {
    if (pricing.mode === 'fixed' && after > before) {
      // One unit's price: every unit counts once for one person, one session.
      return agreed + quote(pricing, { guestCount: 1 }) * (after - before)
    }
    if (before <= 0 || agreed % before !== 0) return agreed
    if (pricing.mode === 'fixed') return (agreed / before) * after
    return quote(pricing, { chosen: agreed / before, guestCount, sessions })
  } catch (error) {
    if (error instanceof PricingError) return agreed
    throw error
  }
}
