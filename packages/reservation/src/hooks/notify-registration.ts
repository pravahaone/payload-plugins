import type { CollectionAfterChangeHook, PayloadRequest } from 'payload'

import type { Fact } from '@pravahaone/payload-messaging/email'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  formattingLocale,
  idOf,
  siteCountryOf,
} from '@pravahaone/shared'

import { sendCancellationNotice } from '../email/cancellation-notice'
import {
  sendRegistrationEmail,
  type RegistrationEmailKind,
  type RegistrationLinks,
} from '../email/registration'
import { sendVouchNeededEmails } from '../email/vouch-needed'
import { eventPlace } from '../lib/event-place'
import { currencyOf } from '../options'
import { bookerOf } from '../server/booker'
import { queuePaymentReminder } from '../server/payment-reminder'
import { queueReminder } from '../server/reminder'
import { cancelledBy, staffToTell } from '../server/staff-to-tell'
import { placeZone } from '../server/time-zone'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/**
 * A registration is told what happened to it:
 * confirmed, waitlisted or waiting for a vouch when it is placed (staff
 * are told of the last at once), promoted when the waitlist
 * lets it in, cancelled when it is cancelled from a state that held or
 * awaited a place, or that the event is off when it went with its event;
 * and a confirmed one has its reminder queued, with
 * the payment reminder when it is settled on arrival and owes something. Runs on
 * every path that changes the status (the member's request, a
 * reopening, the approve endpoint, the promotion, an expired checkout),
 * since it reads the transition, not who made it. A hosted guest hears
 * when confirmed and when cancelled: the same
 * messages, with the ticket on the first, and no account link. A mail
 * failure is logged and never undoes the change.
 */
/**
 * The event a registration is for, whether the document carries it or
 * its id.
 */
const eventOf = async (
  req: PayloadRequest,
  registration: Registration,
): Promise<Event> =>
  typeof registration.event === 'object' && registration.event
    ? registration.event
    : ((await req.payload.findByID({
        collection: EVENTS_SLUG,
        id: registration.event,
        depth: 0,
        overrideAccess: true,
        req,
      })) as Event)

/**
 * Who is told that a registration waits for a vouch: the coordinators of
 * the event's location, and whoever looks after bookings and so may vouch.
 */
const tellStaff = async (
  req: PayloadRequest,
  registration: Registration,
): Promise<void> => {
  try {
    const event = await eventOf(req, registration)
    const customer =
      typeof registration.customer === 'object' && registration.customer
        ? registration.customer
        : null
    await sendVouchNeededEmails({
      eventTitle: event.title,
      guestName:
        customer?.name ||
        customer?.email ||
        registration.guest?.name ||
        registration.guest?.email ||
        'A member',
      payload: req.payload,
      recipients: await staffToTell({
        about: 'bookings',
        locationId: idOf(event.location),
        req,
      }),
      req,
      registration,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell staff a registration waits for a vouch',
      registrationId: String(registration.id),
    })
  }
}

export const notifyRegistration = (
  links: RegistrationLinks,
): CollectionAfterChangeHook<Registration> => {
  return async ({ context, doc, operation, previousDoc, req }) => {
    if (context?.skipRegistrationMail) return doc
    // A hosted guest hears only of a place, staff telling them the rest; a
    // visitor who booked themselves hears all a member does.
    const hosted = bookerOf(doc) === 'hosted'
    const before = operation === 'create' ? null : (previousDoc?.status ?? null)
    if (doc.status === before) return doc
    // A check-in undone at the desk: the guest is there and already confirmed.
    if (before === 'attended') return doc

    let kind: null | RegistrationEmailKind = null
    if (doc.status === 'confirmed') {
      kind = before === 'waitlisted' ? 'promoted' : 'confirmed'
    } else if (doc.status === 'waitlisted' && !hosted) {
      kind = 'waitlisted'
    } else if (doc.status === 'pending' && !hosted) {
      kind = 'pending'
    } else if (
      doc.status === 'cancelled' &&
      (before === 'confirmed' ||
        before === 'waitlisted' ||
        before === 'pending')
    ) {
      // A cancelled event says so, not that the registration was cancelled.
      kind = context?.eventCancelled ? 'eventCancelled' : 'cancelled'
    }

    if (doc.status === 'confirmed') {
      await queueReminder({ payload: req.payload, req, registration: doc })
      await queuePaymentReminder({
        booking: doc,
        collection: REGISTRATIONS_SLUG,
        payload: req.payload,
        req,
      })
    }
    if (!kind) return doc

    // The hook's document holds bare ids; the email needs the member.
    const full = (await req.payload.findByID({
      collection: REGISTRATIONS_SLUG,
      id: doc.id,
      depth: 1,
      overrideAccess: true,
      req,
    })) as Registration
    try {
      await sendRegistrationEmail({
        kind,
        links,
        payload: req.payload,
        req,
        registration: full,
      })
    } catch (error) {
      req.payload.logger.error({
        err: error,
        kind,
        msg: 'reservation: failed to send the registration message',
        registrationId: String(doc.id),
      })
    }
    if (kind === 'pending') await tellStaff(req, full)
    return doc
  }
}

/**
 * Staff are told that a registration which held a place, or waited on
 * their vouch, was cancelled: the event's location's coordinators and
 * whoever looks after bookings, less whoever cancelled it. Runs after the
 * waitlist's promotion, whose count it reads from the write's context, so
 * the notice says where the place went rather than a second mail saying
 * it; and after the linked stay has followed, which the notice names, the
 * stay sending nothing of its own. What the registration had paid, and
 * its stay, is named: nothing is refunded by itself, and staff decide.
 * A waitlisted registration freed nothing and tells no one but its guest.
 * A mail failure is logged and never undoes the cancellation.
 */
export const notifyStaffOfCancellation: CollectionAfterChangeHook<
  Registration
> = async ({ context, doc, operation, previousDoc, req }) => {
  // Staff who called the event off are not told once per registration.
  if (context?.skipRegistrationMail || context?.eventCancelled) return doc
  if (operation !== 'update' || doc.status !== 'cancelled') return doc
  if (previousDoc?.status !== 'confirmed' && previousDoc?.status !== 'pending')
    return doc
  try {
    // At depth 2: the event's location and the linked stay, by name.
    const registration = (await req.payload.findByID({
      collection: REGISTRATIONS_SLUG,
      id: doc.id,
      depth: 2,
      overrideAccess: true,
      req,
    })) as Registration
    const event = await eventOf(req, registration)
    const eventLocation = idOf(event.location)
    // In English, as the admin panel is, and in the location's time zone.
    const when = (iso: string) =>
      formatDateTime(
        iso,
        formattingLocale('en', siteCountryOf(req.payload)),
        placeZone(req.payload, event.location),
      )
    const { heldAt, organizer } = eventPlace(event)
    const member =
      typeof registration.customer === 'object' && registration.customer
        ? registration.customer
        : null
    const guestName = member
      ? member.name || member.email
      : [registration.guest?.honorific, registration.guest?.name]
          .filter(Boolean)
          .join(' ') || 'A guest'
    const email = member?.email ?? registration.guest?.email
    const phone = member
      ? (
          (member.phones ?? []).find((row) => row.isPrimary) ??
          member.phones?.[0]
        )?.number
      : registration.guest?.phone
    const stay =
      typeof registration.reservation === 'object' && registration.reservation
        ? registration.reservation
        : null
    const promoted = Number(context?.promotedOnCancellation ?? 0)
    const paid = registration.payment?.amountPaid ?? 0
    const stayPaid =
      stay?.status === 'cancelled' ? (stay.payment?.amountPaid ?? 0) : 0
    const money = (
      amount: number,
      payment: null | undefined | { currency?: null | string },
    ) =>
      formatAmount(
        amount,
        currencyOf(payment, req.payload),
        formattingLocale('en', siteCountryOf(req.payload)),
      )
    const facts: Fact[] = [
      { label: 'Guest', value: guestName },
      ...(email ? [{ label: 'Email', value: email }] : []),
      ...(phone ? [{ label: 'Phone', value: phone }] : []),
      { label: 'Event', value: event.title },
      ...(heldAt ? [{ label: 'Where', value: heldAt }] : []),
      ...(organizer ? [{ label: 'Organized by', value: organizer.name }] : []),
      {
        label: 'Sessions',
        value: (registration.sessions ?? []).map((session) =>
          session.label
            ? `${session.label} (${when(session.startTime)})`
            : when(session.startTime),
        ),
      },
      { label: 'Places', value: String(registration.guestCount ?? 1) },
      ...(paid > 0
        ? [{ label: 'Paid', value: money(paid, registration.payment) }]
        : []),
      ...(stayPaid > 0
        ? [
            {
              label: 'Paid for the stay',
              value: money(stayPaid, stay?.payment),
            },
          ]
        : []),
      {
        label: 'Cancelled by',
        value: cancelledBy(req, idOf(registration.customer), context),
      },
    ]
    const notes = [
      ...(stay?.status === 'cancelled'
        ? [
            `Its stay (${when(stay.startTime)} to ${when(stay.endTime ?? stay.startTime)}) was cancelled with it, and the room is free for those dates.`,
          ]
        : []),
      ...(previousDoc.status === 'pending'
        ? ['It was waiting on a vouch; it needs none now.']
        : promoted > 0
          ? [
              `The place went to the waitlist: ${promoted} registration${promoted === 1 ? ' was' : 's were'} let in, and each is told.`,
            ]
          : []),
    ]
    await sendCancellationNotice({
      collection: REGISTRATIONS_SLUG,
      facts,
      heading: 'A registration was cancelled',
      id: registration.id,
      intro: `${guestName}'s registration for ${event.title} was cancelled.`,
      notes,
      payload: req.payload,
      recipients: await staffToTell({
        about: 'bookings',
        except: (req.user as null | { email?: null | string })?.email,
        locationId: eventLocation,
        req,
      }),
      req,
      subject: `Registration cancelled: ${guestName}, ${event.title}`,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell staff of a cancelled registration',
      registrationId: String(doc.id),
    })
  }
  return doc
}
