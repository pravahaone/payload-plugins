import {
  isolateObjectProperty,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { derivePublicId } from '@pravahaone/shared/payload'

import { randomCheckInCode } from '../server/ticket-code'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/**
 * Sets a registration's check-in code on create, six characters unique within
 * its event and never changed: what the desk types when the ticket's QR code
 * cannot be scanned. It is checked against the event's other registrations in
 * the same transaction, and the unique index on `(event, checkInCode)` has the
 * final say.
 */
export const stampCheckInCode: CollectionBeforeChangeHook<
  Registration
> = async ({ data, operation, req }) => {
  if (operation !== 'create' || !data || data.checkInCode) return data
  const eventId = idOf(data.event)
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const checkInCode = randomCheckInCode()
    const taken = await req.payload.find({
      collection: REGISTRATIONS_SLUG,
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      select: {},
      where: {
        and: [
          { event: { equals: eventId } },
          { checkInCode: { equals: checkInCode } },
        ],
      },
    })
    if (taken.docs.length === 0) return { ...data, checkInCode }
  }
  return data
}

/**
 * The registration's `publicId`, derived from its real id once the row
 * exists (`derivePublicId`): the visible half of the ticket code, looked
 * up by the desk. Written in one follow-up update that bypasses the
 * module's own hooks, since it is the module writing, not a member.
 */
export const stampRegistrationPublicId: CollectionAfterChangeHook<
  Registration
> = async ({ doc, operation, req }) => {
  if (operation !== 'create' || doc.publicId) return doc
  const publicId = derivePublicId(String(doc.id))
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
