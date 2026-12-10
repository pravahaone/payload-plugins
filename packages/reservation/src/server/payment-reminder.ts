import { createPayloadRequest, isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'
import { idOf } from '@pravahaone/shared'
import { withTransaction } from '@pravahaone/shared/payload'

import {
  sendRegistrationEmail,
  type RegistrationLinks,
} from '../email/registration'
import { sendStayEmail } from '../email/stay'
import { EVENTS_SLUG, REGISTRATIONS_SLUG, STAY_TYPES_SLUG } from '../slugs'
import type { Event, Reservation, Registration, StayType } from '../types'
import type { BookingCollection } from './checkout'
import { lodgingPricing } from './lodging'
import { skippingHooksOf } from './skip-hooks'

/** The task that reminds a booking of what it still owes. */
export const REMIND_PAYMENT_TASK = 'reservationRemindPayment'

const DAY = 24 * 60 * 60 * 1000

/**
 * The settlements a reminder covers: on arrival, told again how to pay;
 * and online, which owes only when its checkout expired or its debit came
 * back while the place stood, told to pay from the account page. A card
 * on file is charged by its own jobs.
 */
const REMINDED: readonly (null | string | undefined)[] = ['now', 'on-arrival']

/**
 * When a booking's payment reminder goes: the price's days before its
 * start. Nothing when the price asks for none, or when that moment has
 * passed: a late booking has just been told how to pay by its
 * confirmation.
 */
export const paymentReminderAt = (
  startTime: null | string | undefined,
  days: null | number | undefined,
  now = Date.now(),
): Date | null => {
  if (!startTime || !days || days <= 0) return null
  const at = new Date(startTime).getTime() - days * DAY
  return at > now ? new Date(at) : null
}

/**
 * The reminder days of the price a booking was made under: the event's
 * for a registration; for a stay, the event's lodging price when it was
 * booked with a registration and the event sets one, else its stay
 * type's.
 */
const reminderDaysOf = async ({
  booking,
  collection,
  payload,
  req,
}: {
  booking:
    | Pick<Reservation, 'registration' | 'service'>
    | Pick<Registration, 'event'>
  collection: BookingCollection
  payload: Payload
  req?: PayloadRequest
}): Promise<null | number | undefined> => {
  const read = { depth: 0, overrideAccess: true, req } as const
  if (collection === REGISTRATIONS_SLUG) {
    const event = await payload.findByID({
      ...read,
      collection: EVENTS_SLUG,
      id: idOf((booking as Pick<Registration, 'event'>).event),
    })
    return event.pricing?.paymentReminderDays
  }
  const stay = booking as Pick<Reservation, 'registration' | 'service'>
  const stayType = (await payload.findByID({
    ...read,
    collection: STAY_TYPES_SLUG,
    id: idOf(stay.service),
  })) as StayType
  const registrationId = idOf(stay.registration)
  if (!registrationId) {
    return stayType.pricing?.paymentReminderDays
  }
  const registration = await payload.findByID({
    ...read,
    collection: REGISTRATIONS_SLUG,
    id: registrationId,
  })
  const event = (await payload.findByID({
    ...read,
    collection: EVENTS_SLUG,
    id: idOf(registration.event)!,
  })) as Event
  return lodgingPricing(event, stayType)?.paymentReminderDays
}

/**
 * Queues the payment reminder for a booking that owes something, paid on
 * arrival or online: a registration when it is confirmed, a stay when its
 * coordinator confirms it. One job per booking, a later queueing replacing the
 * pending one; an online booking paid by then is skipped when the job runs.
 */
export const queuePaymentReminder = async ({
  booking,
  collection,
  payload,
  req,
}: {
  booking: Pick<Reservation | Registration, 'id' | 'payment' | 'startTime'> &
    (
      | Pick<Reservation, 'registration' | 'service'>
      | Pick<Registration, 'event'>
    )
  collection: BookingCollection
  payload: Payload
  req?: PayloadRequest
}): Promise<void> => {
  if (
    !REMINDED.includes(booking.payment?.settlement) ||
    booking.payment?.status !== 'due'
  ) {
    return
  }
  const at = paymentReminderAt(
    booking.startTime,
    await reminderDaysOf({ booking, collection, payload, req }),
  )
  if (!at) return
  await payload.jobs.queue({
    input: { collection, id: String(booking.id) },
    req,
    task: REMIND_PAYMENT_TASK,
    waitUntil: at,
    overrideAccess: true,
  } as never)
}

/**
 * Emails a booking what it owes and how to pay, unless it no longer holds or
 * awaits its place, owes nothing now (a payment in progress included), has been
 * reminded, or is over. A stay is reminded only once confirmed, since a
 * coordinator may still decline a pending one. A booking paid online is sent to
 * its account page (`paymentDueOnline`), one paid on arrival the organization's
 * instructions. Sets `payment.reminderSentAt` with the email queued in the same
 * transaction, then sends it, so a job that runs twice sends once.
 */
export const remindPayment = async ({
  collection,
  id,
  links,
  payload,
}: {
  collection: BookingCollection
  id: string
  links: RegistrationLinks
  payload: Payload
}): Promise<'sent' | 'skipped'> => {
  const booking = (await payload.findByID({
    collection,
    id,
    depth: 1,
    overrideAccess: true,
  })) as Reservation | Registration
  const waiting =
    collection === REGISTRATIONS_SLUG
      ? booking.status === 'confirmed' || booking.status === 'pending'
      : booking.status === 'confirmed'
  if (
    !waiting ||
    booking.payment?.status !== 'due' ||
    !REMINDED.includes(booking.payment.settlement) ||
    booking.payment.reminderSentAt ||
    (booking.endTime && new Date(booking.endTime).getTime() < Date.now())
  ) {
    return 'skipped'
  }
  const kind =
    booking.payment.settlement === 'now' ? 'paymentDueOnline' : 'paymentDue'
  const req = await createPayloadRequest({ payload })
  await withTransaction(req, async () => {
    await payload.update({
      collection,
      id,
      context: {
        skipLinkedStay: true,
        skipRegistrationMail: true,
        ...skippingHooksOf(collection),
      },
      data: { payment: { reminderSentAt: new Date().toISOString() } },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    if (collection === REGISTRATIONS_SLUG) {
      await sendRegistrationEmail({
        kind,
        links,
        payload,
        req,
        registration: booking as Registration,
      })
    } else {
      await sendStayEmail({
        kind,
        payload,
        req,
        reservation: booking as Reservation,
      })
    }
  })
  await deliverQueuedMail(payload)
  return 'sent'
}
