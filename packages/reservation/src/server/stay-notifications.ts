import type { Payload, PayloadRequest } from 'payload'

import {
  type BedNotMovedReason,
  sendBedNeededEmails,
  sendReservationApproverEmails,
} from '../email/notifications'
import { sendStayEmail } from '../email/stay'
import { getReservationOptions } from '../options'
import { LOCATIONS_SLUG, RESERVATIONS_SLUG } from '../slugs'
import type { Location, Reservation } from '../types'
import { getLocationTimezone } from './time-zone'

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
  timezone: string
}> => {
  const location = (await payload
    .findByID({
      collection: LOCATIONS_SLUG,
      id: String(locationId),
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)) as Location | null
  const emails = await getReservationOptions(payload).notify.stays({
    location: locationId,
    payload,
  })
  return {
    approvers: [...new Set(emails.filter(Boolean))].map((email) => ({
      email,
    })),
    locationName: location?.name ?? 'the requested location',
    timezone: getLocationTimezone(payload, location),
  }
}

/**
 * Sends the emails of every new stay request, whether made on its own or booked
 * with an event: an acknowledgment to its guest in their language, and a review
 * request with a link to the admin panel to whom `notify.stays` returns for the
 * location. A failed email is logged and never undoes the request.
 */
export const sendStayRequestedEmails = async ({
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
   * The request the stay was made in. A stay booked with a registration is
   * not committed yet when it is announced, so it is read in that request's
   * transaction; the emails wait for its commit.
   */
  req?: PayloadRequest
  reservation: Pick<Reservation, 'endTime' | 'id' | 'startTime'>
}): Promise<void> => {
  try {
    const { approvers, locationName, timezone } = await stayApprovers(
      payload,
      locationId,
    )
    const guestName = guest.name || guest.email || 'a member'
    // `payload-reserve` sets a missing end from the stay type's duration.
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
      timezone,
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
 * stands without one, and they find the bed. With `notMoved`, tells them of a
 * bed that did not follow its event to other days. A failed email is logged and
 * changes nothing.
 */
export const sendBedNeededNotice = async ({
  eventTitle,
  guestName,
  locationId,
  notMoved,
  payload,
  req,
  registrationId,
}: {
  eventTitle: string
  guestName: string
  locationId: number | string
  notMoved?: BedNotMovedReason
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
      notMoved,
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
