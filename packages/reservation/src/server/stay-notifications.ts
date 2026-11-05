import type { Payload, PayloadRequest } from 'payload'

import {
  sendBedNeededEmails,
  sendReservationApproverEmails,
} from '../email/notifications'
import { sendStayEmail } from '../email/stay'
import { reservationOptions } from '../options'
import { LOCATIONS_SLUG, RESERVATIONS_SLUG } from '../slugs'
import type { Location, Reservation } from '../types'
import { placeZone } from './time-zone'

/**
 * Returns who answers for stays at a location: whom the app's `notify.stays`
 * returns there, each once, with the location's name for the email. Being told
 * grants nothing. Read with `overrideAccess`, outside any transaction, since a
 * notice is sent about documents that already exist.
 */
const stayApprovers = async (
  payload: Payload,
  locationId: number | string,
): Promise<{
  approvers: { email: string }[]
  locationName: string
  timeZone: string
}> => {
  const location = (await payload
    .findByID({
      collection: LOCATIONS_SLUG,
      id: String(locationId),
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)) as Location | null
  const emails = await reservationOptions(payload).notify.stays({
    location: locationId,
    payload,
  })
  return {
    approvers: [...new Set(emails.filter(Boolean))].map((email) => ({
      email,
    })),
    locationName: location?.name ?? 'the requested location',
    timeZone: placeZone(payload, location),
  }
}

/**
 * What every new stay request sends, whether asked for on its own or
 * booked with an event: its guest acknowledged in their language, and
 * every coordinator of the location and whoever may confirm a stay
 * anywhere asked to review, each with a link to the admin. A mail failure
 * is logged and never undoes the request, which already exists.
 */
export const notifyStayRequested = async ({
  guest,
  locationId,
  payload,
  req,
  reservation,
}: {
  guest: {
    email?: null | string
    name?: null | string
    preferredLocale?: null | string
  }
  locationId: number | string
  payload: Payload
  /**
   * The request the stay was made in. A stay booked with a registration
   * is not committed yet when it is announced, and is read in that
   * request's transaction or not at all; the messages wait for its commit.
   */
  req?: PayloadRequest
  reservation: Pick<Reservation, 'endTime' | 'id' | 'startTime'>
}): Promise<void> => {
  try {
    const { approvers, locationName, timeZone } = await stayApprovers(
      payload,
      locationId,
    )
    const guestName = guest.name || guest.email || 'a member'
    // The plugin derives a missing end from the stay type's duration.
    const endTime = reservation.endTime ?? reservation.startTime

    const stay = (await payload
      .findByID({
        collection: RESERVATIONS_SLUG,
        id: reservation.id,
        depth: 1,
        overrideAccess: true,
        ...(req ? { req } : {}),
      })
      .catch(() => null)) as null | Reservation
    if (stay)
      await sendStayEmail({ kind: 'received', payload, req, reservation: stay })

    await sendReservationApproverEmails({
      approvers,
      guestName,
      locationName,
      payload,
      req,
      reservation: {
        endTime,
        id: reservation.id,
        startTime: reservation.startTime,
      },
      timeZone,
    })
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'reservation: failed to send reservation notification emails',
      reservationId: String(reservation.id),
    })
  }
}

/**
 * Tells whom `notify.stays` returns for the location that a registration
 * confirmed other than by its own request asked for a bed and none was free: it
 * stands without one, and they find the bed. A failed email is logged and
 * changes nothing.
 */
export const notifyBedNeeded = async ({
  eventTitle,
  guestName,
  locationId,
  payload,
  req,
  registrationId,
}: {
  eventTitle: string
  guestName: string
  locationId: number | string
  payload: Payload
  /**
   * The request of the write the notice reports; inside its transaction, the
   * notice waits for the commit.
   */
  req?: PayloadRequest
  registrationId: number | string
}): Promise<void> => {
  try {
    const { approvers, locationName } = await stayApprovers(payload, locationId)
    await sendBedNeededEmails({
      approvers,
      eventTitle,
      guestName,
      locationName,
      payload,
      req,
      registrationId,
    })
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell staff of a guest with no bed',
      registrationId: String(registrationId),
    })
  }
}
