import type { CollectionAfterChangeHook } from 'payload'

import type { Fact } from '@pravahaone/payload-messaging/email'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  getFormattingLocale,
  getId,
  getSiteCountry,
} from '@pravahaone/shared'

import { canActOnBooking } from '../access/predicates'
import { sendCancellationNotice } from '../email/cancellation-notice'
import { sendStayEmail } from '../email/stay'
import { getCurrency } from '../options'
import { getStaffRecipients } from '../server/get-staff-recipients'
import { shouldSkipHooks } from '../server/skip-hooks'
import { getLocationTimezone } from '../server/time-zone'
import { RESERVATIONS_SLUG } from '../slugs'
import type { Reservation } from '../types'

/**
 * Tells the location's staff when a guest changes a confirmed stay's nights or
 * party, with the old and new values, since they confirmed it as it was; the
 * guest is emailed when the price changed with it (`requoteStay`), with the
 * nights as a calendar file. A change made by staff sends nothing, and a stay
 * booked with an event follows its registration. A failed email is logged and
 * never undoes the change.
 */
export const sendStayChangedNotice: CollectionAfterChangeHook<
  Reservation
> = async ({ collection, context, doc, operation, previousDoc, req }) => {
  if (operation !== 'update' || !previousDoc) return doc
  if (
    shouldSkipHooks(context, collection.slug) ||
    context?.skipRegistrationMail
  )
    return doc
  if (doc.status !== 'confirmed' || previousDoc.status !== 'confirmed')
    return doc
  if (canActOnBooking(req, previousDoc)) return doc
  const at = (value?: null | string) => (value ? Date.parse(value) : NaN)
  const moved =
    at(doc.startTime) !== at(previousDoc.startTime) ||
    at(doc.endTime) !== at(previousDoc.endTime)
  const grew = (doc.guestCount ?? 1) !== (previousDoc.guestCount ?? 1)
  if (!moved && !grew) return doc
  const priced =
    (doc.payment?.amountAgreed ?? 0) !==
    (previousDoc.payment?.amountAgreed ?? 0)
  try {
    const stay = (await req.payload.findByID({
      collection: RESERVATIONS_SLUG,
      depth: 1,
      id: doc.id,
      overrideAccess: true,
      req,
    })) as Reservation
    if (priced) {
      await sendStayEmail({
        kind: 'changed',
        payload: req.payload,
        req,
        reservation: stay,
      })
    }
    const member =
      typeof stay.customer === 'object' && stay.customer ? stay.customer : null
    const location =
      typeof stay.location === 'object' && stay.location ? stay.location : null
    const guestName = member
      ? member.name || member.email
      : [stay.guest?.honorific, stay.guest?.name].filter(Boolean).join(' ') ||
        'A guest'
    // In English, as the admin panel is, and the nights in the location's
    // time zone.
    const day = (iso?: null | string) =>
      iso
        ? formatDateTime(
            iso,
            getFormattingLocale('en', getSiteCountry(req.payload)),
            getLocationTimezone(req.payload, location),
            {
              dateStyle: 'long',
            },
          )
        : ''
    const money = (amount?: null | number) =>
      formatAmount(
        amount ?? 0,
        getCurrency(stay.payment, req.payload),
        getFormattingLocale('en', getSiteCountry(req.payload)),
      )
    const was = (before: string, now: string) =>
      before === now ? now : `${now} (was ${before})`
    const facts: Fact[] = [
      { label: 'Guest', value: guestName },
      ...(location ? [{ label: 'Location', value: location.name }] : []),
      {
        label: 'Check-in',
        value: was(day(previousDoc.startTime), day(stay.startTime)),
      },
      {
        label: 'Check-out',
        value: was(day(previousDoc.endTime), day(stay.endTime)),
      },
      {
        label: 'Guests',
        value: was(
          String(previousDoc.guestCount ?? 1),
          String(stay.guestCount ?? 1),
        ),
      },
      {
        label: 'Agreed',
        value: was(
          money(previousDoc.payment?.amountAgreed),
          money(stay.payment?.amountAgreed),
        ),
      },
    ]
    const where = location?.name ?? 'its location'
    await sendCancellationNotice({
      collection: RESERVATIONS_SLUG,
      facts,
      heading: 'A confirmed stay was changed',
      id: stay.id,
      intro: `${guestName} changed their confirmed stay at ${where}. It stays confirmed; review it if the room or the price no longer suits.`,
      notes: [],
      payload: req.payload,
      recipients: await getStaffRecipients({
        about: 'stays',
        locationId: getId(stay.location),
        req,
      }),
      req,
      subject: `Stay changed: ${guestName} at ${where}`,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell of a changed stay',
      reservationId: String(doc.id),
    })
  }
  return doc
}
