import { isolateObjectProperty, type PayloadRequest } from 'payload'

import type { Fact } from '@pravahaone/payload-messaging/email'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  isStripeConfigured,
  getStripeClient,
} from '@pravahaone/payload-payment/stripe'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import {
  createRefusalError,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  canOverrideCapacityAt,
  canCheckInGuestsAnywhere,
  canCheckInGuestsAt,
} from '../access/predicates'
import { sendCancellationNotice } from '../email/cancellation-notice'
import { resolveRegistrationDeadlineHours } from '../hooks/resolve-deadline'
import { countSeats } from '../lib/capacity'
import { isWithinSelfServiceWindow } from '../lib/is-within-self-service-window'
import {
  isAwaitingVouch,
  PricingError,
  quoteBooking,
  getUnitMultiplier,
} from '../lib/pricing'
import { hasRegistrationClosed } from '../lib/registration-window'
import { getCurrency } from '../options'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import { REGISTRANT } from './check-in'
import { isCheckoutPaidButUnrecorded } from './checkout'
import { getCancellerName, getStaffRecipients } from './get-staff-recipients'
import { syncLinkedStayNights } from './lodging'
import {
  requireReasonPastLargestParty,
  assertPartyNamed,
  type PartyInput,
} from './party'
import { promoteWaitlistFor, PROMOTION_REASONS } from './promotion'
import {
  asksSeveralSessions,
  assertSessionsNotOver,
  canSeatPartyAtEvent,
  getHeldSeats,
  lockEvent,
  selectSessions,
  snapshotSessions,
} from './registration-placement'
import { queueReminder } from './reminder'

/** What the member is told when their extra person does not fit. */
export const FULL_FOR_MEMBER = 'The hall is full for one more; ask at the desk.'

/** What the check-in desk is told when a change needs staff's reason. */
export const FULL_FOR_CHECK_IN =
  'This change goes over capacity; an editor or an admin makes it, with a reason.'

/** Returns the refusal of a change to a cancelled registration. */
const cancelledAlready = () =>
  createRefusalError(
    409,
    'reservation.refusals.registrationCancelled',
    'This registration is canceled; register again instead.',
  )

/**
 * Changes a registration's sessions or party after placement, the one audited
 * way to do so. The registration is placed again under the event's lock with
 * the new sessions and party, its own seats left out of the count. A member's
 * change, before the self-service deadline, fits or is refused, never partly
 * waitlisted, and adds no person or session once registration has closed; check-in staff may make a change that fits at their events; staff
 * who may override capacity go over it with a reason, recorded as
 * `overrideReason`. A waitlisted registration that now fits is confirmed.
 *
 * Sessions and party members with check-ins cannot be removed. The amount
 * agreed follows the new count and sessions (`requote`); a change that lowers
 * it below what was paid tells staff what is owed back, since nothing refunds
 * it. A change that frees seats promotes the waitlist; a change of sessions
 * queues the reminder again.
 */
export const changeRegistration = async ({
  id,
  party,
  reason,
  req,
  sessionIds,
  severalSessions = false,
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
  /**
   * Whether `sessionIds` may name several sessions of an event attended in one.
   * Only staff who may go over capacity can, and with a `reason`.
   */
  severalSessions?: boolean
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
        throw createRefusalError(
          404,
          'reservation.refusals.registrationNotFound',
          'Registration not found.',
        )
      // Whoever manages bookings acts on any registration, an event
      // coordinator over capacity at their locations' events, and check-in
      // staff on any at the events whose desk they work.
      const overrides = await canOverrideCapacityAt(req, registration.event)
      const desk =
        overrides ||
        (canCheckInGuestsAnywhere(req) &&
          (await canCheckInGuestsAt(req, registration.event)))
      const ownerId = getId(registration.customer)
      if (!desk && String(ownerId) !== String(user.id)) {
        throw createRefusalError(
          404,
          'reservation.refusals.registrationNotFound',
          'Registration not found.',
        )
      }
      if (registration.status === 'cancelled') throw cancelledAlready()
      // The guest's own change is held to the self-service deadline, as their
      // cancellation is; staff are not.
      if (!desk) {
        const hours = await resolveRegistrationDeadlineHours({
          data: registration,
          req,
        })
        if (!isWithinSelfServiceWindow(registration.startTime ?? '', hours)) {
          throw createRefusalError(
            400,
            'reservation.refusals.tooLateToChangeRegistration',
            `Changes to this registration require at least ${hours} hours notice before the event starts.`,
            { hours },
          )
        }
      }
      const eventId = getId(registration.event)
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

      const ownSessions = (registration.sessions ?? []).map(
        (session) => session.session,
      )
      // Staff who may go over capacity may give a registration several
      // sessions of an event attended in one, if they ask for it and give a
      // reason, which is recorded as an override.
      const several =
        overrides &&
        severalSessions &&
        asksSeveralSessions(event, sessionIds ?? ownSessions, ownSessions)
      if (several && !reason?.trim()) {
        throw createRefusalError(
          400,
          'reservation.refusals.checkIn.severalSessionsReasonNeeded',
          'This is more sessions than the event allows. Give a reason; it is recorded on the registration.',
        )
      }
      const selected = selectSessions(
        event,
        sessionIds ?? ownSessions,
        ownSessions,
        several,
      )
      const nextParty = party ?? (registration.party ?? []).map(bareRow)
      const guestCount = nextParty.length + 1
      if (!desk) {
        // Once closed, a guest may give places back or give one to another
        // person, and takes none.
        if (
          hasRegistrationClosed(event, Date.now()) &&
          (guestCount > (registration.guestCount ?? 1) ||
            selected.some((session) => !ownSessions.includes(session.id ?? '')))
        ) {
          throw createRefusalError(
            409,
            'reservation.refusals.registrationClosed',
            'Registration has closed. You can remove people or sessions, or cancel, but you cannot add any.',
          )
        }
        assertSessionsNotOver(event, selected, ownSessions)
      }
      if (party) await assertPartyNamed(req, event, party)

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
        throw createRefusalError(
          409,
          'reservation.refusals.checkedInAlready',
          `${stranded.name} is already checked in for a session this change drops; undo that check-in first.`,
          { name: stranded.name },
        )
      }

      // Does the new shape fit, with this registration's own seats set aside?
      const held = await getHeldSeats({ event, payload, req })
      if (
        registration.status === 'confirmed' ||
        registration.status === 'attended'
      ) {
        for (const attended of registration.sessions ?? []) {
          held.set(
            attended.session,
            (held.get(attended.session) ?? 0) -
              countSeats(event, registration.party),
          )
        }
      }
      const fitting = canSeatPartyAtEvent(
        event,
        held,
        selected.map((session) => session.id ?? ''),
        countSeats(event, nextParty),
      )
      const amountAgreed = requote(event, registration, {
        guestCount,
        sessions: selected.length,
      })
      let status = registration.status
      let overrideReason =
        (several ? reason?.trim() : null) ?? registration.overrideReason ?? null
      // A party that grows is held to the event's limit; one staff already let
      // past it keeps its size.
      if (guestCount > (registration.guestCount ?? 1)) {
        overrideReason =
          requireReasonPastLargestParty({
            event,
            guestCount,
            payload,
            reason,
            staff: desk,
          }) ?? overrideReason
      }
      if (!fitting) {
        if (!desk) {
          throw createRefusalError(
            409,
            'reservation.refusals.full',
            FULL_FOR_MEMBER,
          )
        }
        if (!overrides) {
          throw createRefusalError(
            403,
            'reservation.refusals.checkIn.overCapacity',
            FULL_FOR_CHECK_IN,
          )
        }
        const why = reason?.trim()
        if (!why) {
          throw createRefusalError(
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
        status = isAwaitingVouch(event.pricing, {
          ...registration.payment,
          amountAgreed,
        })
          ? 'pending'
          : 'confirmed'
      }
      // A bank debit in progress was taken against the current price; a
      // change that moves the price waits until it clears or is returned.
      if (
        amountAgreed !== (registration.payment?.amountAgreed ?? 0) &&
        registration.payment?.status === 'processing'
      ) {
        throw createRefusalError(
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
      // So does a checkout the guest has paid whose payment is not recorded
      // yet: it cannot be closed, and what it paid is not known until
      // Stripe's event records it.
      if (
        supersededCheckout &&
        (await isCheckoutPaidButUnrecorded(req, registration.payment))
      ) {
        throw createRefusalError(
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
          // The app's party members; their account is an id.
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
      // A bed on the event's own nights follows the sessions; no room for
      // the new nights, or a bed on other dates that miss them, refuses the
      // change.
      if (sessionsChanged) {
        await syncLinkedStayNights({
          event,
          previous: registration.sessions ?? [],
          req,
          registration: changed,
        })
      }
      const freed =
        (registration.status === 'confirmed' ||
          registration.status === 'attended') &&
        (countSeats(event, nextParty) < countSeats(event, registration.party) ||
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
  if (supersededCheckout && isStripeConfigured(req.payload)) {
    await getStripeClient(req.payload)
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
        getCurrency(changed.payment, payload),
        getFormattingLocale('en', getSiteCountry(payload)),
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
        value: getCancellerName(req, getId(changed.customer)),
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
      recipients: await getStaffRecipients({
        about: 'bookings',
        except: (req.user as null | { email?: null | string })?.email,
        locationId: getId(event.location),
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
 * Returns the amount agreed for the new head count and sessions. Units already
 * booked keep the amount agreed for them, whatever the price is now. With a
 * fixed price, each unit added is charged at today's price and each unit
 * removed gives back what one was booked at. A sliding scale or a suggested
 * amount is quoted again from the guest's per-unit amount, read back from the
 * amount agreed. A registration with a staff discount, or an amount that no
 * longer divides evenly, keeps its amount for staff to revisit.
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
  const before = getUnitMultiplier(pricing.unit, {
    guestCount: registration.guestCount ?? 1,
    nights: 1,
    sessions: Math.max(1, registration.sessions?.length ?? 1),
  })
  const after = getUnitMultiplier(pricing.unit, {
    guestCount,
    nights: 1,
    sessions,
  })
  if (after === before) return agreed
  try {
    if (pricing.mode === 'fixed' && after > before) {
      // One unit's price: one person, one session.
      return (
        agreed + quoteBooking(pricing, { guestCount: 1 }) * (after - before)
      )
    }
    if (before <= 0 || agreed % before !== 0) return agreed
    if (pricing.mode === 'fixed') return (agreed / before) * after
    return quoteBooking(pricing, {
      chosen: agreed / before,
      guestCount,
      sessions,
    })
  } catch (error) {
    if (error instanceof PricingError) return agreed
    throw error
  }
}
