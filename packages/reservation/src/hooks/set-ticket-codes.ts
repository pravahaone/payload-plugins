import {
  isolateObjectProperty,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { generatePublicId } from '@pravahaone/shared/payload'

import { generateCheckInCode } from '../server/ticket-code'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/**
 * Sets a registration's check-in code on create, six characters unique within
 * its event and never changed: what the desk types when the ticket's QR code
 * cannot be scanned. It is checked against the event's other registrations in
 * the same transaction, and the unique index on `(event, checkInCode)` has the
 * final say.
 */
export const setCheckInCode: CollectionBeforeChangeHook<Registration> = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create' || !data || data.checkInCode) return data
  const eventId = getId(data.event)
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const checkInCode = generateCheckInCode()
    const taken = await req.payload.findOne({
      collection: REGISTRATIONS_SLUG,
      depth: 0,
      overrideAccess: true,
      req,
      select: {},
      where: {
        and: [
          { event: { equals: eventId } },
          { checkInCode: { equals: checkInCode } },
        ],
      },
    })
    if (!taken) return { ...data, checkInCode }
  }
  return data
}

/**
 * Sets the registration's `publicId` from its id once it exists
 * (`generatePublicId`): the visible half of the ticket code, which the check-in
 * desk looks up. Written in one follow-up update that skips the plugin's own
 * hooks.
 */
export const setRegistrationPublicId: CollectionAfterChangeHook<
  Registration
> = async ({ doc, operation, req }) => {
  if (operation !== 'create' || doc.publicId) return doc
  const publicId = generatePublicId(String(doc.id))
  await req.payload.update({
    collection: REGISTRATIONS_SLUG,
    id: doc.id,
    context: { skipLinkedStay: true, skipRegistrationHooks: true },
    data: { publicId },
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
  return { ...doc, publicId }
}
