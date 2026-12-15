import type { Payload } from 'payload'

import { NO_ADDRESS } from '../hooks/hosted-guest'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import { buildSkipHooksContext } from './skip-hooks'

const HOSTED = [RESERVATIONS_SLUG, REGISTRATIONS_SLUG] as const

/**
 * Clears the contact details of hosted guests whose bookings ended before
 * `endedBefore`, the plugin's retention rule, and returns how many bookings
 * were cleared. The name stays; the address, email and phone go. A booking an
 * account has claimed drops its guest entirely, since the account is the person
 * now. A booking whose write fails is logged and left for the next run.
 */
export const clearHostedGuestContact = async ({
  endedBefore,
  payload,
}: {
  endedBefore: Date
  payload: Payload
}): Promise<number> => {
  let cleared = 0
  for (const collection of HOSTED) {
    // An app without stays has no stays collection.
    if (!(collection in payload.collections)) continue
    const ended = await payload.find({
      collection,
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      select: { customer: true },
      where: {
        and: [
          { 'guest.name': { exists: true } },
          { endTime: { less_than: endedBefore.toISOString() } },
          {
            or: [
              { 'guest.email': { exists: true } },
              { 'guest.phone': { exists: true } },
              { 'guest.address.streetAddress': { exists: true } },
              { 'guest.address.locality': { exists: true } },
              { 'guest.address.postalCode': { exists: true } },
            ],
          },
        ],
      },
    })
    for (const booking of ended.docs) {
      try {
        await payload.update({
          collection,
          id: booking.id,
          context: {
            skipLinkedStay: true,
            ...buildSkipHooksContext(collection),
          },
          // A booking an account claimed drops its guest entirely.
          data: (booking as { customer?: unknown }).customer
            ? {}
            : { guest: { address: NO_ADDRESS, email: null, phone: null } },
          depth: 0,
          overrideAccess: true,
        })
        cleared += 1
      } catch (error) {
        payload.logger.error({
          err: error,
          msg: `reservation: a hosted guest's contact on ${collection} ${String(booking.id)} was not cleared`,
        })
      }
    }
  }
  return cleared
}
