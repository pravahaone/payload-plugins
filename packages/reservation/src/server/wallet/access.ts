import type { PayloadRequest } from 'payload'

import { checkInGuestsAnywhere, checkInGuestsAt } from '../../access/predicates'
import { TICKET_LINK_PARAM } from '../../lib/routes'
import { REGISTRATIONS_SLUG } from '../../slugs'
import type { Registration } from '../../types'
import { resolveTicketCode, verifyTicketLinkKey } from '../ticket-code'

/**
 * Returns the registration a wallet request is for, read at depth 1, when the
 * caller may have its pass: whoever holds the ticket link's key (`?k=`), its
 * owner, or staff, as for the ticket's page, and only while it holds a place.
 * Otherwise `null`, which reveals no more than an unknown code would.
 */
export const ticketForWallet = async (
  req: PayloadRequest,
  code: string,
): Promise<null | Registration> => {
  const found = await resolveTicketCode(req.payload, code, req)
  if (!found) return null
  const key = req.searchParams?.get(TICKET_LINK_PARAM)
  const linked = Boolean(
    key && verifyTicketLinkKey(req.payload.secret, code, key),
  )
  const ownerId =
    typeof found.customer === 'object' && found.customer
      ? found.customer.id
      : found.customer
  const owner =
    Boolean(req.user) &&
    ownerId !== null &&
    ownerId !== undefined &&
    String(ownerId) === String(req.user?.id)
  if (
    !linked &&
    !owner &&
    !(checkInGuestsAnywhere(req) && (await checkInGuestsAt(req, found.event)))
  ) {
    return null
  }
  const registration = (await req.payload.findByID({
    collection: REGISTRATIONS_SLUG,
    depth: 1,
    id: found.id,
    overrideAccess: true,
    req,
  })) as Registration
  return registration.status === 'confirmed' ||
    registration.status === 'attended'
    ? registration
    : null
}
