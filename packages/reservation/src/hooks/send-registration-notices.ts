import type { CollectionAfterChangeHook, PayloadRequest } from 'payload'

import type { Fact } from '@pravahaone/payload-messaging/email'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  getFormattingLocale,
  getId,
  getSiteCountry,
} from '@pravahaone/shared'

import { sendCancellationNotice } from '../email/cancellation-notice'
import {
  sendRegistrationEmail,
  type RegistrationEmailKind,
  type RegistrationLinks,
} from '../email/registration'
import { sendVouchNeededEmails } from '../email/vouch-needed'
import { getEventVenue } from '../lib/get-event-venue'
import { formatSessionTime, type SessionDays } from '../lib/session-days'
import { getCurrency } from '../options'
import { getBooker } from '../server/booker'
import {
  getCancellerName,
  getStaffRecipients,
} from '../server/get-staff-recipients'
import { queuePaymentReminder } from '../server/payment-reminder'
import { queueReminder } from '../server/reminder'
import { getLocationTimezone } from '../server/time-zone'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/**
 * Returns the event a registration is for, whether the document holds it or
 * its id.
 */
const getRegistrationEvent = async (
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
 * Tells staff that a registration waits for a vouch: the coordinators of the
 * event's location, and whoever manages bookings and so may vouch.
 */
const tellStaff = async (
  req: PayloadRequest,
  registration: Registration,
): Promise<void> => {
  try {
    const event = await getRegistrationEvent(req, registration)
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
      recipients: await getStaffRecipients({
        about: 'bookings',
        locationId: getId(event.location),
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

/**
 * Returns the hook that emails a registration's guest about its status:
 * confirmed, waitlisted or waiting for a vouch when placed (staff are told of
 * the last at once), promoted from the waitlist, cancelled from a status that
 * held or awaited a place, or the event cancelled. A confirmed registration
 * has its reminder queued, and its payment reminder when it owes something
 * paid on arrival; one given an address later has its reminder queued then.
 *
 * Runs on every path that changes the status (a request, a reopening, an
 * approval, a promotion, an expired checkout), since it reads the change, not
 * who made it. A hosted guest is emailed only when confirmed and when
 * cancelled, without an account link. A failed email is logged and never
 * undoes the change.
 */
export const sendRegistrationNotices = (
  links: RegistrationLinks,
): CollectionAfterChangeHook<Registration> => {
  return async ({ context, doc, operation, previousDoc, req }) => {
    if (context?.skipRegistrationMail) return doc
    // A hosted guest hears only of a place, staff telling them the rest; a
    // visitor who booked themselves hears all a member does.
    const hosted = getBooker(doc) === 'hosted'
    const before = operation === 'create' ? null : (previousDoc?.status ?? null)
    if (doc.status === before) {
      // Confirmed with no address, its reminder had nobody to write to.
      if (
        doc.status === 'confirmed' &&
        !doc.reminderSentAt &&
        doc.guest?.email &&
        !previousDoc?.guest?.email
      ) {
        await queueReminder({ payload: req.payload, req, registration: doc })
      }
      return doc
    }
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
 * Tells staff that a registration which held a place, or waited for their
 * vouch, was cancelled: the coordinators of the event's location and whoever
 * manages bookings, except whoever cancelled it. The email names what was paid
 * and the linked stay, since nothing is refunded automatically. A waitlisted
 * registration freed nothing and tells only its guest. A failed email is logged
 * and never undoes the cancellation.
 *
 * Runs after the waitlist's promotion, whose count it reads from the write's
 * context, so one email says where the place went; and after the linked stay
 * was cancelled, which sends nothing of its own.
 */
export const sendStaffCancellationNotice: CollectionAfterChangeHook<
  Registration
> = async ({ context, doc, operation, previousDoc, req }) => {
  // Staff who cancelled the event are not told once per registration.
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
    const event = await getRegistrationEvent(req, registration)
    const eventLocation = getId(event.location)
    // In English, as the admin panel is, and in the location's time zone.
    const when = (iso: string) =>
      formatDateTime(
        iso,
        getFormattingLocale('en', getSiteCountry(req.payload)),
        getLocationTimezone(req.payload, event.location),
      )
    const at = (session: SessionDays & { startTime: string }) =>
      formatSessionTime(
        session,
        getFormattingLocale('en', getSiteCountry(req.payload)),
        getLocationTimezone(req.payload, event.location),
      )
    const { heldAt, organizer } = getEventVenue(event)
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
        getCurrency(payment, req.payload),
        getFormattingLocale('en', getSiteCountry(req.payload)),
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
          session.label ? `${session.label} (${at(session)})` : at(session),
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
        label: 'Canceled by',
        value: getCancellerName(req, getId(registration.customer), context),
      },
    ]
    const registrationsWere =
      promoted === 1 ? 'registration was' : 'registrations were'
    const notes = [
      ...(stay?.status === 'cancelled'
        ? [
            `Its stay (${when(stay.startTime)} to ${when(stay.endTime ?? stay.startTime)}) was canceled with it, and the room is free for those dates.`,
          ]
        : []),
      ...(previousDoc.status === 'pending'
        ? ['It was waiting on a vouch; it needs none now.']
        : promoted > 0
          ? [
              `The place went to the waitlist: ${promoted} ${registrationsWere} let in, and each is told.`,
            ]
          : []),
    ]
    await sendCancellationNotice({
      collection: REGISTRATIONS_SLUG,
      facts,
      heading: 'A registration was canceled',
      id: registration.id,
      intro: `${guestName}'s registration for ${event.title} was canceled.`,
      notes,
      payload: req.payload,
      recipients: await getStaffRecipients({
        about: 'bookings',
        except: (req.user as null | { email?: null | string })?.email,
        locationId: eventLocation,
        req,
      }),
      req,
      subject: `Registration canceled: ${guestName}, ${event.title}`,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell staff of a canceled registration',
      registrationId: String(doc.id),
    })
  }
  return doc
}
