import type { CollectionAfterChangeHook } from 'payload'

import type { Fact } from '@pravahaone/payload-messaging/email'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  getFormattingLocale,
  getId,
  getSiteCountry,
} from '@pravahaone/shared'

import { sendCancellationNotice } from '../email/cancellation-notice'
import { sendStayEmail } from '../email/stay'
import { getCurrency } from '../options'
import {
  getCancellerName,
  getStaffRecipients,
} from '../server/get-staff-recipients'
import { getLocationTimezone } from '../server/time-zone'
import { RESERVATIONS_SLUG, STAY_ROOMS_SLUG } from '../slugs'
import type { Reservation, StayRoom } from '../types'

/**
 * Emails a cancelled stay's guest (the member or the hosted guest) in their
 * language, and the location's staff: its coordinators and whoever may confirm
 * stays anywhere, except whoever cancelled it. Runs on every path that cancels
 * (the guest, staff, an expired checkout), after the deadline check, so a
 * refused cancellation sends nothing. A stay cancelled with its registration
 * sends nothing of its own.
 *
 * The guest's email names the location and dates, never the room; the staff's
 * has the room, the guest's contact details, their travel notes and what was
 * paid, since nothing is refunded automatically. A failed email is logged and
 * never undoes the cancellation.
 */
export const sendStayCancelledNotice: CollectionAfterChangeHook<
  Reservation
> = async ({ context, doc, previousDoc, req }) => {
  if (context?.skipRegistrationMail || context?.cancelledWithRegistration)
    return doc
  if (doc.status !== 'cancelled' || previousDoc?.status === 'cancelled')
    return doc
  if (!previousDoc) return doc
  try {
    // The hook's document holds bare ids; the emails need the member.
    const stay = (await req.payload.findByID({
      collection: RESERVATIONS_SLUG,
      id: doc.id,
      depth: 1,
      overrideAccess: true,
      req,
    })) as Reservation
    await sendStayEmail({
      kind: 'cancelled',
      payload: req.payload,
      req,
      reservation: stay,
    })

    const member =
      typeof stay.customer === 'object' && stay.customer ? stay.customer : null
    const roomId = getId(stay.resource)
    const room = (
      typeof stay.resource === 'object' && stay.resource
        ? stay.resource
        : roomId
          ? await req.payload
              .findByID({
                collection: STAY_ROOMS_SLUG,
                id: roomId,
                depth: 0,
                overrideAccess: true,
                req,
              })
              .catch(() => null)
          : null
    ) as null | StayRoom
    const location =
      typeof stay.location === 'object' && stay.location ? stay.location : null
    const locationId = getId(stay.location)
    // In English, as the admin panel is, and the nights in the location's
    // time zone.
    const dateLabel = (iso: string) =>
      formatDateTime(
        iso,
        getFormattingLocale('en', getSiteCountry(req.payload)),
        getLocationTimezone(req.payload, location),
        {
          dateStyle: 'long',
        },
      )
    const guestName = member
      ? member.name || member.email
      : [stay.guest?.honorific, stay.guest?.name].filter(Boolean).join(' ') ||
        'A guest'
    const phone = member
      ? (
          (member.phones ?? []).find((row) => row.isPrimary) ??
          member.phones?.[0]
        )?.number
      : stay.guest?.phone
    const email = member?.email ?? stay.guest?.email
    const actor = (req.user as null | { email?: null | string })?.email
    const paid = stay.payment?.amountPaid ?? 0
    const facts: Fact[] = [
      { label: 'Guest', value: guestName },
      ...(email ? [{ label: 'Email', value: email }] : []),
      ...(phone ? [{ label: 'Phone', value: phone }] : []),
      ...(location ? [{ label: 'Location', value: location.name }] : []),
      ...(room?.name ? [{ label: 'Room', value: room.name }] : []),
      { label: 'Check-in', value: dateLabel(stay.startTime) },
      {
        label: 'Check-out',
        value: dateLabel(stay.endTime ?? stay.startTime),
      },
      { label: 'Guests', value: String(stay.guestCount ?? 1) },
      ...(paid > 0
        ? [
            {
              label: 'Paid',
              value: formatAmount(
                paid,
                getCurrency(stay.payment, req.payload),
                getFormattingLocale('en', getSiteCountry(req.payload)),
              ),
            },
          ]
        : []),
      ...(stay.travelNotes
        ? [{ label: 'Travel notes', value: stay.travelNotes }]
        : []),
      {
        label: 'Cancelled by',
        value: getCancellerName(req, getId(stay.customer), context),
      },
    ]
    const where = location?.name ?? 'its location'
    await sendCancellationNotice({
      collection: RESERVATIONS_SLUG,
      facts,
      heading: 'A stay was cancelled',
      id: stay.id,
      intro:
        previousDoc.status === 'pending'
          ? `${guestName}'s stay request at ${where} was cancelled before it was confirmed; it needs no review.`
          : `${guestName}'s stay at ${where} was cancelled, and its room is free for those dates.`,
      payload: req.payload,
      recipients: await getStaffRecipients({
        about: 'stays',
        except: actor,
        locationId,
        req,
      }),
      req,
      subject: `Stay cancelled: ${guestName} at ${where}`,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell of a cancelled stay',
      reservationId: String(doc.id),
    })
  }
  return doc
}
