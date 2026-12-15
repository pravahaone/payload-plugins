import type { CollectionAfterChangeHook } from 'payload'

import { sendStayEmail } from '../email/stay'
import { queuePaymentReminder } from '../server/payment-reminder'
import { RESERVATIONS_SLUG } from '../slugs'
import type { Reservation } from '../types'

/**
 * Emails a stay's guest when a coordinator confirms it, in their language, with
 * the nights as a calendar file and, when it is paid outside the processor,
 * what it owes and how to pay. A member's stay has its payment reminder queued;
 * staff remind a hosted guest. A failed email is logged and never undoes the
 * confirmation.
 */
export const sendStayConfirmedNotice: CollectionAfterChangeHook<
  Reservation
> = async ({ context, doc, previousDoc, req }) => {
  if (context?.skipRegistrationMail) return doc
  if (!doc.customer && !(doc.guest?.name && doc.guest.email)) return doc
  if (doc.status !== 'confirmed' || previousDoc?.status === 'confirmed') {
    return doc
  }
  try {
    // The hook's document holds bare ids; the email needs the member.
    const reservation = (await req.payload.findByID({
      collection: RESERVATIONS_SLUG,
      id: doc.id,
      depth: 1,
      overrideAccess: true,
      req,
    })) as Reservation
    await sendStayEmail({
      kind: 'confirmed',
      payload: req.payload,
      req,
      reservation,
    })
    if (!doc.customer) return doc
    await queuePaymentReminder({
      booking: reservation,
      collection: RESERVATIONS_SLUG,
      payload: req.payload,
      req,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell a stay it was confirmed',
      reservationId: String(doc.id),
    })
  }
  return doc
}
